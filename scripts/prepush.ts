import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

/**
 * The quick check before a push (`npm run prepush`, 1–3 minutes): the same fast steps as CI's
 * checks job, then only the e2e that the change can break. Playwright's --only-changed follows
 * imports, but e2e reach the app through the browser, so a change in src/ selects no e2e at all.
 * So the e2e are picked here:
 * - e2e files changed since origin/main run;
 * - any change to the app (src, public, index.html, vite config) adds the screen-wide sweeps
 *   (layout, a11y) and the main play-through, where most breakage shows up.
 * The full suite still runs in CI.
 */
const base = process.argv.find((arg) => arg.startsWith("--base="))?.slice("--base=".length) ?? "origin/main";

const run = (command: string, args: string[]) => {
  console.log(`\n$ ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0) {
    console.error(`\n落ちました: ${command} ${args.join(" ")}`);
    process.exit(result.status ?? 1);
  }
};

const changed = [
  ...git(["diff", "--name-only", `${base}...HEAD`]),
  ...git(["diff", "--name-only", "HEAD"]),
  ...git(["ls-files", "--others", "--exclude-standard"]),
].filter((file, index, all) => all.indexOf(file) === index);

run("npm", ["run", "lint"]);
run("npm", ["run", "lint:ratchet"]);
run("npm", ["run", "typecheck"]);
run("npm", ["test"]);
run("npm", ["run", "check"]);
run("npx", ["tsx", "scripts/release-gate.ts", `--since=${base}`, "--until=HEAD"]);

const specs = new Set(changed.filter((file) => /^e2e\/.+\.spec\.ts$/.test(file) && existsSync(file)));
const appChanged = changed.some((file) => /^(src|public)\//.test(file) || ["index.html", "vite.config.ts", "package.json", "package-lock.json"].includes(file));
const helpersChanged = changed.some((file) => /^e2e\/(?!.+\.spec\.ts$)/.test(file) || file === "playwright.config.ts");
if (appChanged || helpersChanged) {
  for (const spec of ["e2e/layout.spec.ts", "e2e/layout-sweep.spec.ts", "e2e/a11y.spec.ts", "e2e/play.spec.ts"]) if (existsSync(spec)) specs.add(spec);
}
if (specs.size === 0) {
  console.log("\ne2e に関わる変更はありません。");
} else {
  run("npx", ["playwright", "test", ...specs]);
  // Playwright has just built dist/ for production: hold it to the size budget, as CI does.
  if (appChanged) run("npm", ["run", "size"]);
  console.log("\nCI ではすべての e2e が走ります。");
}

function git(args: string[]): string[] {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (result.status !== 0) return [];
  return result.stdout.split("\n").map((line) => line.trim()).filter(Boolean);
}
