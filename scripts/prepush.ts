import { spawn, spawnSync } from "node:child_process";
import { checkNeeded, plan, readFiles, scenesEnv, secondsOf, SWEEPS } from "./affected.ts";

/**
 * The quick check before a push (`npm run prepush`): the same fast steps as CI's checks job, side
 * by side, then only the e2e that the change can break (scripts/affected.ts, as CI does).
 *
 * When that is a lot (the change reaches every screen), CI's shards are faster than one machine:
 * here run the e2e files that changed themselves (not the two sweeps over every screen), the way through a level, the layout of the play
 * screen and the moves between screens. `--all` runs the whole choice here all the same.
 */
const base = process.argv.find((arg) => arg.startsWith("--base="))?.slice("--base=".length) ?? "origin/main";
/** Test-seconds, as CI counts them; about the same here on four cores. */
const LOCAL_SECONDS = 150;
const QUICK = ["e2e/play.spec.ts", "e2e/layout.spec.ts", "e2e/keyboard.spec.ts", "e2e/back.spec.ts"];

const changed = [
  ...git(["diff", "--name-only", "--no-renames", `${base}...HEAD`]),
  ...git(["diff", "--name-only", "--no-renames", "HEAD"]),
  ...git(["ls-files", "--others", "--exclude-standard"]),
].filter((file, index, all) => all.indexOf(file) === index);

const files = readFiles();
const chosen = changed.length > 0 ? plan(changed, files) : { full: "", specs: [], scenes: [] };
const seconds = secondsOf(chosen, files);
const heavy = seconds > LOCAL_SECONDS && !process.argv.includes("--all");
const specs = heavy ? [...new Set([...QUICK, ...changed.filter((file) => /^e2e\/[^/]+\.spec\.ts$/.test(file) && files.has(file) && !SWEEPS.includes(file))])] : chosen.specs;
console.log(`この変更に関わる e2e: ${chosen.specs.length} ファイル${chosen.full ? `（全部: ${chosen.full}）` : ""}${heavy ? `。多いので手元では ${specs.length} ファイルだけ回し、残りは CI に任せます（全部回すなら --all）` : ""}`);
if (chosen.scenes && chosen.scenes.length > 0 && !heavy) console.log(`全画面の検査で開く画面: ${chosen.scenes.join("・")}`);

// `npm run prepush -- --list`: only say which e2e would run.
if (process.argv.includes("--list")) {
  console.log(specs.join("\n") || "(e2e なし)");
  process.exit(0);
}

const quick: [string, string[]][] = [
  ["npm", ["run", "lint"]],
  ["npm", ["run", "lint:ratchet"]],
  ["npm", ["run", "typecheck"]],
  ["npm", ["test"]],
  // A minute, and only puzzles and the code that weighs them can change it. CI always runs it.
  ...(checkNeeded(changed, files) || process.argv.includes("--all") ? [["npm", ["run", "check"]] as [string, string[]]] : []),
  ["npx", ["tsx", "scripts/release-gate.ts", `--since=${base}`, "--until=HEAD"]],
];
const results = await Promise.all(quick.map(([command, args]) => quietly(command, args)));
if (results.includes(false)) process.exit(1);

if (specs.length === 0) {
  console.log("\ne2e に関わる変更はありません。");
} else {
  run("npx", ["playwright", "test", ...specs], { E2E_SCENES: heavy ? "" : scenesEnv(chosen) });
  // Playwright has just built dist/ for production: hold it to the size budget, as CI does.
  run("npm", ["run", "size"]);
}

/** Runs beside others: its output is shown only when it fails, so they don't mix. */
function quietly(command: string, args: string[]): Promise<boolean> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => {
      const name = `${command} ${args.join(" ")}`;
      if (code === 0) console.log(`ok ${name}（${Math.round((Date.now() - started) / 1000)}秒）`);
      else console.error(`\n${output}\n落ちました: ${name}`);
      resolve(code === 0);
    });
  });
}

function run(command: string, args: string[], env: Record<string, string> = {}) {
  console.log(`\n$ ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { stdio: "inherit", env: { ...process.env, ...env } });
  if (result.status !== 0) {
    console.error(`\n落ちました: ${command} ${args.join(" ")}`);
    process.exit(result.status ?? 1);
  }
}

function git(args: string[]): string[] {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (result.status !== 0) return [];
  return result.stdout.split("\n").map((line) => line.trim()).filter(Boolean);
}
