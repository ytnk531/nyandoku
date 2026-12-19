import { describe, expect, it } from "vitest";
import ladderData from "../src/data/ladder.json";
import levelScores from "../src/data/level-scores.json";
import extraPack2 from "../src/data/puzzles-extra-2.json";
import extraPack from "../src/data/puzzles-extra.json";
import normalPack from "../src/data/puzzles-normal.json";
import hardPack from "../src/data/puzzles-hard.json";
import ultraPack from "../src/data/puzzles-ultra.json";
import { EXTRA3_FROM } from "../src/game/chapters.ts";
import { EXTRA_ENTRIES, extraEntry } from "../src/game/extra-index.ts";
import { EXTRA_FIRST_STEP, extraLadderIds, LATE_FIRST_STEP, roundOf, sectionIds, sectionLength, SECTIONS } from "../src/game/loops.ts";
import { EXTRA_FROM, OFF_LADDER, orderLadder } from "../src/game/ladder-order.ts";
import { CATALOG, CHAPTERS, LADDER, LADDER_METAS, loadPuzzle, metasForChapter, nextMeta, openLevelCount } from "../src/game/catalog.ts";
import type { Difficulty, Puzzle } from "../src/game/types.ts";
import { canOpen, continueTarget, openSteps, opensOnClear, progressFor } from "../src/progress.ts";
import { emptySave, isCleared, planLoad, recordClear, type SaveFile } from "../src/storage.ts";

const now = "2026-12-06T12:00:00.000Z";
/** Each section of 番外 as laid out (loops.ts SECTIONS): count, first, last and a digest of the ids. */
const ROUND_ORDER = [
  [855, "normal-2556", "normal-2985", -1363259486],
  [1000, "normal-2056", "normal-2555", -1333213922],
];
const KEYS = { current: "save", legacy: "old" };
const hashOf = (id: string) => CATALOG.find((meta) => meta.id === id)!.hash;
const stepOf = (id: string) => CATALOG.find((meta) => meta.id === id)!.step;

describe("ladder", () => {
  it("places every puzzle but the ones taken off exactly once, numbered 1..N", () => {
    // The rounds of 番外 (loops.ts) keep the most fun of the earlier 番外 boards; the rest are off too.
    const rounds = new Set(extraLadderIds(EXTRA_ENTRIES));
    const leftOut = (meta: (typeof CATALOG)[number]) => meta.level >= EXTRA_FROM && meta.difficulty === "normal" && !rounds.has(meta.id);
    const on = CATALOG.filter((meta) => !OFF_LADDER.has(meta.id) && !leftOut(meta));
    for (const meta of CATALOG.filter(leftOut)) expect(meta.step).toBe(0);
    expect(LADDER.length).toBe(on.length);
    expect(new Set(LADDER.map((entry) => entry.id)).size).toBe(on.length);
    expect(LADDER_METAS.map((meta) => meta.step)).toEqual(on.map((_, index) => index + 1));
    for (const meta of on) expect(meta.step).toBeGreaterThan(0);
    for (const id of OFF_LADDER) expect(CATALOG.find((meta) => meta.id === id)?.step).toBe(0);
  });

  it("keeps chapters in technique order, each a single run", () => {
    const order = LADDER_METAS.map((meta) => CHAPTERS.indexOf(meta.chapter));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const chapter of CHAPTERS) expect(metasForChapter(chapter).length).toBeGreaterThan(0);
  });

  it("never gets easier from one chapter to the next", () => {
    const scores = levelScores as Record<string, { difficulty: number }>;
    // 番外 (extra) comes after 上級 at 中級's level on purpose; the technique chapters climb.
    const climbing = CHAPTERS.filter((chapter) => chapter !== "extra");
    for (let index = 1; index < climbing.length; index += 1) {
      const before = Math.max(...metasForChapter(climbing[index - 1]!).map((meta) => scores[meta.id]!.difficulty));
      const after = Math.min(...metasForChapter(climbing[index]!).map((meta) => scores[meta.id]!.difficulty));
      expect(after).toBeGreaterThan(before);
    }
  });

  it("loads a 番外 board from its own chunk, and a normal one from the normal pack", async () => {
    for (const extra of [metasForChapter("extra")[0]!, metasForChapter("extra").at(-1)!]) expect((await loadPuzzle(extra))?.id).toBe(extra.id);
    expect((await loadPuzzle(CATALOG.find((meta) => meta.id === "normal-1")!))?.id).toBe("normal-1");
    expect((normalPack as Puzzle[]).every((puzzle) => puzzle.level < EXTRA_FROM)).toBe(true);
  });

  it("fills 番外 with normal-201… boards as hard as 中級, after every level that was there before", () => {
    const scores = levelScores as Record<string, { difficulty: number; key: string | null }>;
    const extra = metasForChapter("extra");
    const extraDifficulty = (id: string) => extraEntry(id)!.difficulty;
    expect(extra.length).toBeGreaterThan(0);
    for (const meta of extra) {
      expect(meta.difficulty).toBe("normal");
      expect(meta.level).toBeGreaterThanOrEqual(EXTRA_FROM);
      expect(scores[meta.id]).toBeUndefined();
    }
    const pair = metasForChapter("pair").map((meta) => scores[meta.id]!.difficulty);
    for (const meta of extra.filter((one) => one.level < EXTRA3_FROM)) {
      expect(extraDifficulty(meta.id)).toBeGreaterThanOrEqual(Math.min(...pair));
      expect(extraDifficulty(meta.id)).toBeLessThanOrEqual(Math.max(...pair));
    }
    // Added last: the steps of the 145 levels before it did not move.
    expect(extra[0]!.step).toBe(LADDER_METAS.length - extra.length + 1);
    expect(LADDER_METAS.filter((meta) => meta.chapter !== "extra").every((meta) => meta.level < EXTRA_FROM || meta.difficulty !== "normal")).toBe(true);
  });

  it("lays 番外 out in rounds, each in the same rhythm, through レベル2000", () => {
    const rounds = LADDER_METAS.filter((meta) => meta.step >= EXTRA_FIRST_STEP);
    expect(rounds).toEqual(metasForChapter("extra"));
    expect(rounds.length).toBe(SECTIONS.reduce((sum, section) => sum + sectionLength(section), 0));
    expect(rounds.at(-1)!.step).toBe(2000);
    for (const meta of rounds) {
      const place = roundOf(meta.step)!;
      const section = SECTIONS.find((one) => meta.step >= one.firstStep && meta.step < one.firstStep + sectionLength(one))!;
      if (place.slot === "old") expect(meta.level >= section.old[0] && meta.level < section.old[1]).toBe(true);
      else expect(meta.level).toBeGreaterThanOrEqual(section.newFrom);
      if (place.slot === "warmup") expect(meta.size).toBe(8);
      if (place.slot === "pair11" || place.slot === "group11" || place.slot === "boss") expect(meta.size).toBe(11);
      if (place.slot === "group10") expect(meta.size).toBe(10);
      // Every round closes with its 大物.
      expect(place.boss).toBe(place.slot === "boss");
    }
    expect(roundOf(EXTRA_FIRST_STEP - 1)).toBeNull();
    expect(roundOf(EXTRA_FIRST_STEP)).toMatchObject({ round: 1, position: 1, length: 15 });
    expect(roundOf(LATE_FIRST_STEP)).toMatchObject({ round: 44, position: 1, length: 20 });
    expect(roundOf(2000)).toMatchObject({ round: 93, position: 20, boss: true });
    expect(roundOf(2001)).toBeNull();
    expect(SECTIONS[0]!.firstStep).toBe((ladderData as unknown[]).length + 1);
  });

  it("keeps a player's clears in the rounds when the order changes", () => {
    // Clears are kept by board, so a board cleared before the rounds is still cleared wherever it went.
    const boardInRound = LADDER_METAS.find((meta) => meta.step === LATE_FIRST_STEP + 2)!;
    const leftOut = CATALOG.find((meta) => meta.level >= EXTRA_FROM && meta.difficulty === "normal" && meta.step === 0)!;
    const save = emptySave(now);
    recordClear(save, boardInRound.id, 1000, 0, 0, now);
    recordClear(save, leftOut.id, 1000, 0, 0, now);
    expect(isCleared(save, boardInRound.id)).toBe(true);
    expect(isCleared(save, leftOut.id)).toBe(true);
    expect(canOpen(save, boardInRound)).toBe(true);
  });

  it("still finishes a 番外 board the rounds left out, when it was half done", () => {
    const leftOut = CATALOG.find((meta) => meta.level >= EXTRA_FROM && meta.difficulty === "normal" && meta.step === 0)!;
    expect(leftOut.chapter).toBe("extra");
    const save = emptySave(now);
    for (const meta of LADDER_METAS.slice(0, 20)) recordClear(save, meta.id, 1000, 0, 0, now);
    save.lastPuzzleId = leftOut.id;
    expect(continueTarget(save)?.meta.id).not.toBe(leftOut.id);
    save.games[leftOut.id] = { cells: [], moves: 0, elapsedMs: 0 } as unknown as SaveFile["games"][string];
    expect(continueTarget(save)?.meta.id).toBe(leftOut.id);
  });

  it("keeps the rounds' order fixed (a change would move levels players have open)", () => {
    const digests = SECTIONS.map((section) => {
      const ids = sectionIds(EXTRA_ENTRIES, section) ?? [];
      let hash = 0;
      for (const char of ids.join(",")) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
      return [ids.length, ids[0] ?? "", ids.at(-1) ?? "", hash];
    });
    expect(digests).toEqual(ROUND_ORDER);
  });

  // Ordering traces every board in 8 orientations (stableSearchTime): do it once.
  let ordered: ReturnType<typeof orderLadder> | null = null;
  const ladderRows = () => (ordered ??= orderLadder([...normalPack, ...extraPack, ...extraPack2, ...hardPack, ...ultraPack] as Puzzle[]));

  it("is up to date with the packs (rerun scripts/build-ladder.ts after a pack rebuild)", { timeout: 90_000 }, () => {
    const rows = ladderRows().map(({ id, chapter }) => ({ id, chapter }));
    // 番外 is laid out in rounds by loops.ts, not by orderLadder.
    const technique = EXTRA_FIRST_STEP - 1;
    expect(rows.slice(0, technique)).toEqual(LADDER.slice(0, technique));
  });

  it("starts each chapter with the puzzles that take the least searching", { timeout: 90_000 }, () => {
    // Old normal 6–10 (attack and lock, 12–16 findings) right after 6×6 singles felt hard in play.
    const rows = ladderRows();
    for (const chapter of CHAPTERS.filter((item) => item !== "extra")) {
      const searches = rows.filter((row) => row.chapter === chapter).map((row) => row.search);
      expect([...searches].sort((a, b) => a - b)).toEqual(searches);
    }
    const intro = rows.filter((row) => row.chapter === "intro").map((row) => row.search);
    const attack = rows.filter((row) => row.chapter === "attack").map((row) => row.search);
    expect(Math.max(...intro)).toBeLessThan(Math.min(...attack));
  });

  it("goes on to the next step across chapters", () => {
    const lastIntro = metasForChapter("intro").at(-1)!;
    expect(nextMeta(lastIntro.id)?.chapter).toBe("attack");
    expect(nextMeta(LADDER_METAS.at(-1)!.id)).toBeUndefined();
  });
});

describe("unlocking on the ladder", () => {
  it("opens the first 10 steps for a new player, then 10 more per 10 clears", () => {
    const save = emptySave(now);
    expect(openSteps(save)).toBe(10);
    expect(canOpen(save, LADDER_METAS[9]!)).toBe(true);
    expect(canOpen(save, LADDER_METAS[10]!)).toBe(false);
    for (const meta of LADDER_METAS.slice(0, 9)) recordClear(save, meta.id, 1000, 0, 0, now);
    expect(opensOnClear(save, LADDER_METAS[9]!.id)).toBe(10);
    recordClear(save, LADDER_METAS[9]!.id, 1000, 0, 0, now);
    expect(openSteps(save)).toBe(20);
    expect(opensOnClear(save, LADDER_METAS[9]!.id)).toBe(10);
    expect(continueTarget(save)?.meta.step).toBe(11);
  });

  it("locks a chapter that starts past the open steps", () => {
    const save = emptySave(now);
    expect(progressFor(save, "intro").choice.locked).toBe(false);
    expect(progressFor(save, "group").choice.locked).toBe(true);
  });
});

/** A save as the three-pack game (packVersion 3) wrote it. */
function packThreeSave(clears: string[], extra: Partial<Record<string, unknown>> = {}) {
  const cleared: Record<string, { firstClearedAt: string; bestMs: number }> = {};
  for (const id of clears) cleared[hashOf(id)] = { firstClearedAt: now, bestMs: 61_000 };
  return {
    schemaVersion: 4,
    createdAt: now,
    updatedAt: now,
    progress: { cleared, unlockFloor: {}, packConverted: true, packVersion: 3, lastPlayed: { normal: "normal-12" } },
    wallet: { points: 777, earnedLog: [{ puzzleId: "normal-1", points: 20, at: now }] },
    avatars: { owned: ["hachiware", "mike"], selected: "mike" },
    accessories: { owned: ["glasses"], equipped: { face: "glasses" } },
    ratings: { [hashOf("normal-3")]: { rating: "good", reasons: [], text: "", at: now, solveMs: null, mistakes: null } },
    feedback: { installId: "keep", outbox: [] },
    settings: {},
    lastPuzzleId: "ultra-7",
    games: { "ultra-7": { puzzleId: "ultra-7", user: ["empty"], history: [], elapsedMs: 5000, timerActive: false, hintsUsed: 0, mistakes: 0, lives: 3, hash: hashOf("ultra-7") } },
    ...extra,
  };
}

function load(raw: unknown): { save: SaveFile; wrote: boolean } {
  const plan = planLoad({ current: JSON.stringify(raw), legacy: null }, KEYS, now);
  expect(plan.readOnly).toBe(false);
  return { save: plan.save, wrote: plan.writes.some((write) => write.key === KEYS.current) };
}

function oldOpen(save: SaveFile, difficulty: Difficulty, clears: number): string[] {
  const open = openLevelCount(50, clears, false, save.progress.unlockFloor[difficulty] ?? 0);
  return CATALOG.filter((meta) => meta.difficulty === difficulty && meta.level <= open).map((meta) => meta.id);
}

describe("moving a three-pack save onto the ladder", () => {
  const normalClears = Array.from({ length: 12 }, (_, index) => `normal-${index + 1}`);
  const hardClears = ["hard-1", "hard-2", "hard-3"];
  const raw = packThreeSave([...normalClears, ...hardClears]);

  it("keeps every clear, point, cat, item, rating and unfinished board", () => {
    const { save, wrote } = load(raw);
    expect(wrote).toBe(true);
    for (const id of [...normalClears, ...hardClears]) expect(isCleared(save, id)).toBe(true);
    expect(isCleared(save, "normal-13")).toBe(false);
    expect(save.progress.cleared[hashOf("normal-1")]?.bestMs).toBe(61_000);
    expect(save.wallet).toEqual(raw.wallet);
    expect(save.avatars).toEqual(raw.avatars);
    expect(save.accessories).toEqual(raw.accessories);
    expect(Object.keys(save.ratings)).toEqual(Object.keys(raw.ratings));
    expect(save.games["ultra-7"]?.elapsedMs).toBe(5000);
    expect(save.lastPuzzleId).toBe("ultra-7");
    expect(continueTarget(save)?.meta.id).toBe("ultra-7");
  });

  it("keeps open every level the old packs had open, and the unfinished board", () => {
    const { save } = load(raw);
    expect(save.progress.packVersion).toBe(4);
    const before = [...oldOpen(save, "normal", 12), ...oldOpen(save, "hard", 3), "ultra-7"];
    expect(before).toContain("normal-20");
    expect(before).toContain("hard-10");
    for (const id of before) expect(canOpen(save, CATALOG.find((meta) => meta.id === id)!), id).toBe(true);
    expect(save.progress.ladderFloor).toBe(Math.max(...before.map(stepOf)));
  });

  it("does not open packs the player never cleared anything in", () => {
    const { save } = load(packThreeSave(["normal-1"], { games: {}, lastPuzzleId: null, progress: { cleared: { [hashOf("normal-1")]: { firstClearedAt: now } }, unlockFloor: { normal: 10, hard: 10, ultra: 10 }, packConverted: true, packVersion: 3 } }));
    expect(save.progress.ladderFloor).toBe(Math.max(...oldOpen(save, "normal", 1).map(stepOf)));
    expect(canOpen(save, CATALOG.find((meta) => meta.id === "ultra-50")!)).toBe(false);
  });

  it("runs once: a later load keeps the floor and writes nothing new", () => {
    const first = load(raw).save;
    const again = load(JSON.parse(JSON.stringify(first)));
    expect(again.wrote).toBe(false);
    expect(again.save.progress.ladderFloor).toBe(first.progress.ladderFloor);
    expect(again.save.progress.packVersion).toBe(4);
  });

  it("gives a new or empty save no floor", () => {
    expect(emptySave(now).progress.ladderFloor).toBe(0);
    const { save } = load(packThreeSave([], { games: {}, lastPuzzleId: null }));
    expect(save.progress.ladderFloor).toBe(0);
    expect(openSteps(save)).toBe(10);
  });
});
