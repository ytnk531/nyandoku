import { describe, expect, it } from "vitest";
import { checkNeeded, kindOf, ON_SCREEN, plan, readFiles, scenesEnv, secondsOf, shardsOf, strangersIn } from "../scripts/affected.ts";
import { EVERY_SCENE } from "../e2e/scenes.ts";

const files = readFiles();
const all = [...files.keys()].filter((file) => /^e2e\/[^/]+\.spec\.ts$/.test(file));

describe("plan", () => {
  it.each(["package-lock.json", "vite.config.ts", "index.html", "public/sw.js", "src/App.tsx", "src/index.css", "src/storage.ts", "src/env.ts", ".github/workflows/ci.yml", "scripts/affected.ts", "src/game/solver.ts"])("runs everything for %s", (file) => {
    const result = plan([file], files);
    expect(result.full).toContain(file);
    expect(result).toMatchObject({ specs: all.sort(), scenes: null });
  });

  it("runs everything when it can't tell: a deleted file, a file of a new kind, no files", () => {
    expect(plan(["src/components/Gone.tsx"], files).full).not.toBe("");
    expect(plan(["something.new"], files).full).not.toBe("");
    expect(plan([], files).full).not.toBe("");
    expect(plan(["src/components/CatRoom.tsx", "src/App.tsx"], files).full).not.toBe("");
  });

  it("opens only the screens that show the changed component", () => {
    const { full, specs, scenes } = plan(["src/components/RankingScreen.tsx"], files);
    expect(full).toBe("");
    expect(scenes).toEqual(["ランキング"]);
    expect(specs).toEqual(expect.arrayContaining(["e2e/a11y.spec.ts", "e2e/layout-sweep.spec.ts", "e2e/play.spec.ts", "e2e/ranking.spec.ts"]));
    expect(specs.length).toBeLessThan(all.length / 3);
  });

  it("follows imports down to the file that changed", () => {
    expect(plan(["src/storage-risk.ts"], files).scenes).toContain("設定");
    expect(plan(["src/game/hint.ts"], files).scenes).toEqual(expect.arrayContaining(["ヒント", "プレイ"]));
    expect(plan(["src/game/hint.ts"], files).scenes).not.toContain("手筋集");
  });

  it("counts what a spec's helpers open, words on the page and first-visit dialogs", () => {
    // autoMarkOff (helpers.ts) turns a switch off in settings; ura.spec enters by the paw there.
    expect(plan(["src/components/SettingsDialog.tsx"], files).specs).toEqual(expect.arrayContaining(["e2e/timer.spec.ts", "e2e/color.spec.ts", "e2e/playlog.spec.ts", "e2e/ura.spec.ts"]));
    // These name the rules by their title, or meet them for want of skipIntros.
    expect(plan(["src/components/RuleGuide.tsx"], files).specs).toEqual(expect.arrayContaining(["e2e/keyboard.spec.ts", "e2e/release.spec.ts", "e2e/web.spec.ts", "e2e/aha.spec.ts"]));
  });

  it("keeps ねこの裏口 and the game apart", () => {
    expect(plan(["src/ura/hands.ts"], files)).toEqual({ full: "", specs: ["e2e/ura.spec.ts"], scenes: [] });
    expect(plan(["src/ura/packs/jirai.json"], files).specs).toEqual(["e2e/ura.spec.ts"]);
    expect(plan(["src/components/RankingScreen.tsx"], files).specs).not.toContain("e2e/ura.spec.ts");
  });

  it("runs a changed e2e file, and those that load a changed helper", () => {
    expect(plan(["e2e/back.spec.ts"], files).specs).toEqual(["e2e/back.spec.ts"]);
    expect(plan(["e2e/layout-probe.ts"], files)).toMatchObject({ full: "", scenes: null });
    expect(plan(["e2e/layout-probe.ts"], files).specs).toContain("e2e/layout-sweep.spec.ts");
  });

  it("runs no e2e for docs, unit tests and tools", () => {
    expect(plan(["README.md", "tests/ladder.test.ts", "scripts/promote.ts"], files)).toEqual({ full: "", specs: [], scenes: [] });
  });

  it("doesn't run everything for a new release note or new levels", () => {
    const note = plan(["docs/release-notes/2026-12-03-next-tap.json", "src/release/notes.ts"], files);
    expect(note.full).toBe("");
    expect(note.scenes).toEqual(expect.arrayContaining(["ホーム", "お知らせ"]));
    expect(note.specs).toContain("e2e/release.spec.ts");
    const levels = plan(["src/data/extra-index.json", "src/data/puzzles-extra-3.json"], files);
    expect(levels.full).toBe("");
    expect(levels.scenes).toContain("レベル一覧");
    expect(levels.specs).toEqual(expect.arrayContaining(["e2e/extra.spec.ts", "e2e/chapter-goal.spec.ts"]));
    expect(plan(["src/data/accessory-fit.json"], files).full).not.toBe("");
  });

  it("gives a small change fewer seconds than everything", () => {
    expect(secondsOf(plan(["src/components/RankingScreen.tsx"], files), files)).toBeLessThan(secondsOf(plan(["src/App.tsx"], files), files) / 3);
    expect(scenesEnv(plan(["src/App.tsx"], files))).toBe("");
  });
});

describe("shardsOf", () => {
  const limits = { seconds: 150, most: 8 };
  it("deals out every file and every slice of the scenes exactly once", () => {
    const shards = shardsOf(plan(["src/App.tsx"], files), files, limits);
    expect(shards.length).toBeGreaterThan(4);
    const sweeps = ["e2e/a11y.spec.ts", "e2e/layout-sweep.spec.ts"];
    const whole = shards.flatMap((shard) => shard.specs.split(" ")).filter((spec) => !sweeps.includes(spec));
    expect(whole.sort()).toEqual(all.filter((spec) => !sweeps.includes(spec)).sort());
    const slices = shards.flatMap((shard) => shard.slices.split("/")[0]!.split(",").filter(Boolean).map(Number));
    expect(slices.sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, index) => index));
    for (const shard of shards) for (const sweep of sweeps) expect(shard.specs.includes(sweep)).toBe(shard.slices !== "");
  });
  it("uses one machine for a small change, and never cuts more slices than there are scenes", () => {
    expect(shardsOf(plan(["src/components/TechniquesScreen.tsx"], files), files, limits)).toHaveLength(1);
    expect(shardsOf(plan(["src/components/TechniquesScreen.tsx"], files), files, limits)[0]!.slices).toBe("0/1");
    expect(shardsOf(plan(["src/ura/hands.ts"], files), files, limits)[0]!.specs).toBe("e2e/ura.spec.ts");
  });
});

describe("checkNeeded", () => {
  it("is for puzzles and the code that weighs them", () => {
    expect(checkNeeded(["src/game/human.ts"], files)).toBe(true);
    expect(checkNeeded(["src/data/puzzles-extra.json"], files)).toBe(true);
    expect(checkNeeded(["src/components/CatRoom.tsx", "src/ura/hands.ts", "README.md"], files)).toBe(false);
  });
});

describe("ON_SCREEN", () => {
  it("names a line for every scene, a scene for every line, and components that exist", () => {
    expect(EVERY_SCENE.filter((scene) => !kindOf(scene.name)).map((scene) => scene.name)).toEqual([]);
    const kinds = new Set(EVERY_SCENE.map((scene) => kindOf(scene.name)));
    for (const [kind, components] of ON_SCREEN) {
      expect(kinds, kind).toContain(kind);
      for (const component of components) expect(files.has(`src/components/${component}.tsx`), component).toBe(true);
    }
  });

  it("notices a component the scene isn't said to show", () => {
    expect(strangersIn("ねこ部屋", ["cat-room", "room-points"], files)).toEqual([]);
    expect(strangersIn("ランキング", ["cat-room"], files).join()).toContain("CatRoom");
  });
});
