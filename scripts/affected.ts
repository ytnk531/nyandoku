import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { onlyDocs } from "./deploy-plan.ts";

/**
 * Which e2e a change can break. The e2e reach the app through the browser, so Playwright's
 * --only-changed sees no link between a file in src/ and any test. Here the link is made from the
 * app's own imports: a test needs running when something on the screens it opens imports, however
 * far down, a file that changed.
 *
 * Used by `npm run prepush` (against origin/main) and by CI (scripts/ci-plan.ts, against the last
 * commit that passed). When the answer isn't clear, everything runs. ci.yml also runs everything
 * once a night, for what this can't see. Node runs this file as it is (no npm ci in CI's plan
 * job), so it may import only Node's own modules and files like itself.
 */
export type Plan = {
  /** Why everything runs, or "" when the change could be narrowed down. */
  full: string;
  /** e2e files to run. */
  specs: string[];
  /** The kinds of scene (ON_SCREEN) the two sweeps open; null: all of them. */
  scenes: string[] | null;
};

export const SWEEPS = ["e2e/a11y.spec.ts", "e2e/layout-sweep.spec.ts"];
/** Always run after a change to the app: the way from home to a cleared level. */
const APP_SMOKE = "e2e/play.spec.ts";
const URA_SMOKE = "e2e/ura.spec.ts";
const URA_ENTRY = "src/ura/main.ts";
/** The frame around every screen. A change that reaches it other than through a component can show anywhere. */
const SHELL = ["src/main.tsx", "src/App.tsx"];
/** Files behind the build and the test runs themselves. */
const EVERYTHING = [/^package(-lock)?\.json$/, /^index\.html$/, /^vite\.config\.ts$/, /^playwright\.config\.ts$/, /^tsconfig[^/]*\.json$/, /^public\//, /^\.github\/workflows\/ci\.yml$/, /^scripts\/(affected|ci-plan|deploy-plan|generate-puzzles)\.ts$/, /^e2e\/fonts\.conf$/];
/** Files no e2e can notice: unit tests cover them, or nothing on the site uses them. */
const NO_E2E = [/^tests\//, /^scripts\//, /^docs\//, /^art\//, /^\.claude\//, /^\.github\//, /^vitest\.config\.ts$/, /^\.gitignore$/, /^\.gitattributes$/, /^\.oxlintrc\.json$/, /^firestore\./, /^firebase\.json$/, /^playwright\.visual\.config\.ts$/, /^e2e\/visual-check\.shots\.ts$/, /\.md$/];

/**
 * What the app is filled with, not made of: release notes and levels. The frame loads them, so by
 * imports alone each new note or batch of levels would run everything, and those are most commits.
 * The unit tests check the content itself; here run the screens that list it and one level played.
 */
const CONTENT: { files: RegExp; shownIn: string[]; scenes: string[] }[] = [
  { files: /^(docs\/release-notes\/[^/]+\.json|src\/release\/notes\.ts)$/, shownIn: ["WhatsNew"], scenes: ["ホーム", "お知らせ"] },
  { files: /^src\/data\/(catalog-index|extra-index|ladder|level-scores|puzzles-[a-z0-9-]+|random-pool)\.json$/, shownIn: ["LevelsScreen", "RandomScreen"], scenes: ["ホーム", "レベル一覧", "ランダム", "プレイ", "クリア"] },
];

/**
 * The components on screen in each kind of scene (e2e/scenes.ts), by how the scene's name starts.
 * A scene that fits no line fails to load, and the layout sweep fails when a scene shows a
 * component that its line doesn't lead to (strangersIn).
 */
export const ON_SCREEN: [string, string[]][] = [
  ["ホーム", ["HomeScreen", "WhatsNew", "RuleGuide", "SaveTrouble"]],
  ["レベル一覧", ["LevelsScreen"]],
  ["手筋集", ["TechniquesScreen"]],
  ["ランキング", ["RankingScreen"]],
  ["贈り物", ["GiftNotice", "HomeScreen"]],
  ["今日の1問", ["GameScreen"]],
  ["ランダム 出した", ["RandomScreen"]],
  ["ランダム", ["GameScreen"]],
  ["プレイ", ["GameScreen"]],
  ["ヒント", ["GameScreen"]],
  ["クリア", ["GameScreen"]],
  ["ゲームオーバー", ["GameScreen"]],
  ["設定", ["SettingsDialog", "HomeScreen"]],
  ["遊び方", ["RuleGuide", "HomeScreen"]],
  ["ねこ部屋", ["CatRoom", "HomeScreen"]],
  ["お知らせ", ["WhatsNew", "HomeScreen"]],
  ["集計", ["StatsConsent", "HomeScreen"]],
];

/** What the plan reads: the text of every file it may look at, by path from the repository's root. */
export type Files = Map<string, string>;

export function readFiles(): Files {
  const files: Files = new Map();
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (/\.(tsx?|css|json)$/.test(path)) files.set(path, path.endsWith(".json") ? "" : readFileSync(path, "utf8"));
    }
  };
  for (const dir of ["src", "e2e", "scripts"]) if (existsSync(dir)) walk(dir);
  return files;
}

/** Files each file loads: static and lazy imports, and `import.meta.glob`. Type-only imports are the type check's job. */
export function importsOf(files: Files): Map<string, string[]> {
  const all = [...files.keys()];
  const out = new Map<string, string[]>();
  for (const [path, text] of files) {
    const found = new Set<string>();
    const add = (to: string) => {
      // The two modules vite.config.ts swaps by environment: both count.
      if (to === "@nyandoku/accessory-sheet") return ["src/debug/sheet-disabled.tsx", "src/debug/sheet-enabled.tsx"].forEach((file) => found.add(file));
      if (to === "@nyandoku/level-sample") return ["src/level-sample/disabled.tsx", "src/level-sample/enabled.tsx"].forEach((file) => found.add(file));
      if (to.startsWith(".")) found.add(normalize(join(dirname(path), to)));
    };
    for (const [, to] of text.matchAll(/(?:^|[\n;])\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/g)) add(to!);
    for (const [, to] of text.matchAll(/\bimport\(\s*["']([^"']+)["']/g)) add(to!);
    for (const [, to] of text.matchAll(/@import\s+["']([^"']+)["']/g)) add(to!);
    for (const [, glob] of text.matchAll(/import\.meta\.glob(?:<[^(]*>)?\(\s*["']([^"']+)["']/g)) {
      const [before, after] = normalize(join(dirname(path), glob!)).split("*") as [string, string];
      for (const file of all) if (file.startsWith(before) && file.endsWith(after)) found.add(file);
    }
    out.set(path, [...found].filter((file) => files.has(file)));
  }
  return out;
}

/** A file and everything it loads. */
function reach(imports: Map<string, string[]>, roots: string[]): Set<string> {
  const seen = new Set<string>();
  const todo = [...roots];
  for (let file = todo.pop(); file; file = todo.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    todo.push(...(imports.get(file) ?? []));
  }
  return seen;
}

/** The line of ON_SCREEN a scene belongs to: the first whose start its name has. */
export const kindOf = (scene: string) => ON_SCREEN.find(([start]) => scene.startsWith(start))?.[0];
const component = (name: string) => `src/components/${name}.tsx`;
const rootsOf = (kind: string) => ON_SCREEN.find(([start]) => start === kind)![1].map(component);

/** data-testid names a source file gives out; a name built from a value (`cell-${row}`) counts by its start. */
function testids(text: string): { exact: Set<string>; starts: string[] } {
  const exact = new Set([...text.matchAll(/(?:data-testid|testId)(?::|=|\s=)\s*\{?\s*["'`]([\w-]+)["'`]/g)].map((match) => match[1]!));
  const starts = [...text.matchAll(/data-testid=(?:\{`|")([\w-]+-)\$\{/g)].map((match) => match[1]!);
  return { exact, starts };
}

/** A spec's text, with the functions it calls in the e2e files it loads (helpers.ts): what those open, it opens. */
function withHelpers(spec: string, loaded: Set<string>, files: Files): string {
  const parts = [...loaded].filter((file) => file.startsWith("e2e/") && file !== spec && !EVERY_SPEC.includes(file))
    .flatMap((file) => (files.get(file) ?? "").split(/^(?=(?:export )?(?:async )?(?:function|const) )/m))
    .map((text) => ({ text, name: /^(?:export )?(?:async )?(?:function|const) (\w+)/.exec(text)?.[1] }));
  let out = files.get(spec) ?? "";
  for (let again = true; again; ) {
    again = false;
    for (const part of parts) {
      if (!part.name || !new RegExp(`\\b${part.name}\\b`).test(out)) continue;
      out += `\n${part.text}`;
      part.name = undefined;
      again = true;
    }
  }
  return out;
}

/** The Japanese a spec looks for on the page: in quotes or a pattern, not in a test's title or a comment. */
function wordsOnPage(text: string): string[] {
  const code = text.replace(/^\s*(\/\/|\/?\*).*$/gm, "").replace(/^\s*test(\.\w+)?\(.*$/gm, "");
  const quoted = [...code.matchAll(/(["'`\/])((?:(?!\1)[^\n\\]|\\.)+)\1/g)].map((match) => match[2]!);
  return [...new Set(quoted.flatMap((words) => words.match(/[\u3040-\u30ff\u4e00-\u9fff]{3,}/g) ?? []))];
}
/** Words in more components than this (レベル, ポイント) say nothing about where a spec goes. */
const COMMON = 3;
/**
 * What every spec loads. It opens nothing: it marks the dialogs of a first visit as seen, but not
 * the rules (that takes skipIntros), nor the newest note in a test whose title is about notes.
 */
const EVERY_SPEC = ["e2e/fixture.ts", "e2e/seen.ts"];

export function plan(changed: readonly string[], files: Files): Plan {
  const e2e = [...files.keys()].filter((file) => /^e2e\/[^/]+\.spec\.ts$/.test(file)).sort();
  const everything = (full: string): Plan => ({ full, specs: e2e, scenes: null });
  if (changed.length === 0) return everything("変わったファイルがわかりません");
  const rest = changed.filter((file) => {
    if ([...EVERYTHING, ...CONTENT.map((entry) => entry.files)].some((pattern) => pattern.test(file))) return true;
    return !onlyDocs([file]) && !NO_E2E.some((pattern) => pattern.test(file));
  });
  for (const file of rest) if (EVERYTHING.some((pattern) => pattern.test(file))) return everything(file);

  const imports = importsOf(files);
  const specs = new Set<string>();
  const scenes = new Set<string>();
  let allScenes = false;

  // Changed e2e files: the specs that are, or load, them.
  const tests = rest.filter((file) => file.startsWith("e2e/"));
  for (const file of tests) {
    const snapshot = /^(e2e\/[^/]+\.spec\.ts)-snapshots\//.exec(file)?.[1];
    if (snapshot) specs.add(snapshot);
  }
  for (const spec of e2e) {
    const loaded = reach(imports, [spec]);
    if (!tests.some((file) => loaded.has(file))) continue;
    specs.add(spec);
    if (SWEEPS.includes(spec)) allScenes = true;
  }

  // Changed app files. ねこの裏口 is a page of its own.
  const content = CONTENT.filter((entry) => rest.some((file) => entry.files.test(file)));
  const app = rest.filter((file) => !file.startsWith("e2e/") && !content.some((entry) => entry.files.test(file)));
  if (app.length > 0 || content.length > 0) {
    const ura = reach(imports, [URA_ENTRY]);
    const inUra = (file: string) => ura.has(file) || file === "ura.html" || file.startsWith("src/ura/");
    if (app.some(inUra)) specs.add(URA_SMOKE);

    // What the frame loads without going through a component.
    const isComponent = (file: string) => /^src\/components\/[^/]+\.tsx$/.test(file);
    const frame = reach(new Map([...imports].map(([file, to]) => [file, to.filter((next) => !isComponent(next))])), SHELL);
    const main = reach(imports, SHELL);
    const build = reach(imports, ["scripts/generate-puzzles.ts"]);
    // Nothing on the site loads it (a generator's own file, types only): the smoke test is enough.
    const unused = (file: string) => files.has(file) && !main.has(file) && !ura.has(file) && !build.has(file);
    if (app.some(unused)) specs.add(APP_SMOKE);
    const inMain = app.filter((file) => main.has(file) || !(inUra(file) || unused(file)));
    for (const file of inMain) {
      if (!files.has(file)) return everything(`${file}（どの画面で使うかわかりません）`);
      if (build.has(file)) return everything(`${file}（問題づくりに使います）`);
      if (frame.has(file)) return everything(`${file}（すべての画面に関わります）`);
    }
    if (inMain.length > 0 || content.length > 0) {
      specs.add(APP_SMOKE);
      const shown = content.flatMap((entry) => entry.shownIn.map(component));
      const touches = (roots: string[]) => {
        const loaded = reach(imports, roots);
        return inMain.some((file) => loaded.has(file)) || roots.some((file) => shown.includes(file));
      };
      for (const entry of content) for (const kind of entry.scenes) scenes.add(kind);
      for (const [kind] of ON_SCREEN) if (touches(rootsOf(kind))) scenes.add(kind);
      if (scenes.size > 0) for (const sweep of SWEEPS) specs.add(sweep);

      const given = [...files].filter(([file]) => /^src\/.+\.tsx$/.test(file)).map(([file, text]) => ({ file, text, ...testids(text) }));
      for (const spec of e2e.filter((file) => !SWEEPS.includes(file))) {
        const loaded = reach(imports, [spec]);
        const text = withHelpers(spec, loaded, files);
        const words = new Set([...text.matchAll(/["'`]([\w-]+)(?=["'`]|\$\{)/g)].map((match) => match[1]!));
        const seen = wordsOnPage(text).filter((word) => given.filter((source) => source.text.includes(word)).length <= COMMON);
        const roots = given.filter((source) => [...words].some((word) => source.exact.has(word) || source.starts.some((start) => word.startsWith(start))) || (!SHELL.includes(source.file) && seen.some((word) => source.text.includes(word)))).map(({ file }) => file);
        if (!text.includes("skipIntros(")) roots.push(component("RuleGuide"));
        if (/新しくなった|お知らせ/.test(files.get(spec) ?? "")) roots.push(component("WhatsNew"));
        // A spec that opens scenes, or names nothing we can place, could be about any screen.
        if (loaded.has("e2e/scenes.ts") || roots.length === 0 || roots.some((file) => SHELL.includes(file)) || touches(roots)) specs.add(spec);
      }
    }
  }
  return { full: "", specs: [...specs].filter((spec) => files.has(spec)).sort(), scenes: allScenes ? null : [...scenes] };
}

/** Whether `npm run check` (the puzzles' difficulty and order, a minute) can come out differently: a puzzle or the code that weighs it changed. */
export function checkNeeded(changed: readonly string[], files: Files): boolean {
  const loaded = reach(importsOf(files), ["scripts/check-evaluation.ts"]);
  return changed.some((file) => loaded.has(file) || /^(src\/data\/|package(-lock)?\.json$)/.test(file) || (!files.has(file) && /^(src\/game|scripts)\//.test(file)));
}

/** Seconds of tests measured in the files that take long or make tests in a loop; the others go by their number of tests. */
const SECONDS: Record<string, number> = { "e2e/ura.spec.ts": 180, "e2e/solve.spec.ts": 110, "e2e/layout.spec.ts": 70, "e2e/avatars.spec.ts": 40, "e2e/sync.spec.ts": 35 };
const PER_TEST = 2.5;
const PER_SCENE: Record<string, number> = { "e2e/a11y.spec.ts": 2.5, "e2e/layout-sweep.spec.ts": 7 };

/** The scenes a plan opens, about: chapters made in a loop count once. */
function sceneCount({ scenes }: Plan, files: Files): number {
  const names = [...(files.get("e2e/scenes.ts") ?? "").matchAll(/name: ["`]([^"`]+)["`]/g)].map((match) => match[1]!);
  return names.filter((name) => !scenes || scenes.includes(kindOf(name) ?? "")).length;
}

function costOf(spec: string, plan: Plan, files: Files): number {
  const perScene = PER_SCENE[spec];
  if (perScene) return perScene * sceneCount(plan, files);
  return SECONDS[spec] ?? PER_TEST * [...(files.get(spec) ?? "").matchAll(/^\s*test\(/gm)].length;
}

/** About how many seconds of tests a plan is; two workers do two of them at a time. */
export const secondsOf = (plan: Plan, files: Files): number => plan.specs.reduce((sum, spec) => sum + costOf(spec, plan, files), 0);

export type Shard = { shard: number; specs: string; slices: string };
/**
 * The plan on as many machines as it needs, about the same seconds on each. Playwright's --shard
 * deals out tests by number, and put nearly all of the layout sweep, whose tests are the slowest,
 * on one machine. Here whole files are dealt out longest first, and the sweeps in slices
 * (every nth scene, E2E_SLICES in e2e/scenes.ts).
 */
export function shardsOf(chosen: Plan, files: Files, { seconds, most }: { seconds: number; most: number }): Shard[] {
  const slices = Math.min(12, sceneCount(chosen, files));
  const parts = chosen.specs.flatMap((spec): { spec: string; slice: number; cost: number }[] => {
    const cost = costOf(spec, chosen, files);
    if (!SWEEPS.includes(spec) || slices === 0) return [{ spec, slice: -1, cost }];
    // Both sweeps of a slice go together: the slices are the machine's, not the file's.
    if (spec === SWEEPS[1] && chosen.specs.includes(SWEEPS[0]!)) return [];
    const both = SWEEPS.filter((sweep) => chosen.specs.includes(sweep));
    const each = both.reduce((sum, sweep) => sum + costOf(sweep, chosen, files), 0) / slices;
    return Array.from({ length: slices }, (_, slice) => ({ spec: both.join(" "), slice, cost: each }));
  }).sort((a, b) => b.cost - a.cost);
  // A little over the limit isn't worth another machine's setup.
  const count = Math.min(most, parts.length, Math.max(1, Math.ceil(secondsOf(chosen, files) / seconds - 0.25)));
  const machines = Array.from({ length: count }, () => ({ cost: 0, specs: new Set<string>(), slices: [] as number[] }));
  for (const part of parts) {
    const least = machines.reduce((a, b) => (b.cost < a.cost ? b : a));
    least.cost += part.cost;
    for (const spec of part.spec.split(" ")) least.specs.add(spec);
    if (part.slice >= 0) least.slices.push(part.slice);
  }
  return machines.map((machine, index) => ({
    shard: index + 1,
    specs: [...machine.specs].sort().join(" "),
    slices: machine.slices.length > 0 ? `${machine.slices.sort((a, b) => a - b).join(",")}/${slices}` : "",
  }));
}

/** For the e2e run's environment (E2E_SCENES): e2e/scenes.ts opens only these kinds. Empty: all. */
export const scenesEnv = ({ scenes }: Plan) => (scenes ?? []).join("\n");

/**
 * Components seen in a scene that its line in ON_SCREEN doesn't lead to: a change to them would
 * leave the scene out. `ids`: the data-testid names on the page.
 */
export function strangersIn(scene: string, ids: readonly string[], files: Files): string[] {
  const loaded = reach(importsOf(files), rootsOf(kindOf(scene)!));
  const given = [...files].filter(([file]) => /^src\/components\/.+\.tsx$/.test(file)).map(([file, text]) => ({ file, ...testids(text) }));
  const out = new Set<string>();
  for (const id of ids) {
    const owners = given.filter(({ exact, starts }) => exact.has(id) || starts.some((start) => id.startsWith(start))).map(({ file }) => file);
    if (owners.length > 0 && !owners.some((file) => loaded.has(file))) out.add(`${owners.join(" / ")}（${id}）`);
  }
  return [...out];
}
