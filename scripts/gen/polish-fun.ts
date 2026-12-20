/**
 * Raise the remembered fun ("ねこ心拍", src/game/experience.ts) of the puzzles that are in the
 * packs now, by moving region borders from each current puzzle. A puzzle is replaced only when
 * the new board still meets its level's spec (same key technique, counts and climaxes, no
 * trial), keeps the board size, givens and the older deduce.ts tier (points and quotas use it),
 * and gains at least MIN_GAIN fun. The level ID stays; the old board's hash becomes an alias of
 * the new one, so clears carry over and only an unfinished board of a changed puzzle restarts.
 *
 *   PARTS=4 PART=0 npx tsx scripts/gen/polish-fun.ts make   # one of 4 parallel workers
 *   SCRATCH=3 BELOW=60 ... make                            # also try 3 fresh boards per slot under 60
 *   npx tsx scripts/gen/polish-fun.ts apply                 # writes packs, index, aliases, scores
 *   npx tsx scripts/build-ladder.ts && npx tsx scripts/gen/build-human.ts rescore
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalKey } from "../../src/game/canonical.ts";
import { scorePuzzle, shapeScore } from "../../src/game/evaluate.ts";
import { traceHuman } from "../../src/game/human.ts";
import { scoreHuman, specFor, specGap } from "../../src/game/human-score.ts";
import { EXTRA_FROM } from "../../src/game/chapters.ts";
import { minRegionFor } from "../../src/game/opening.ts";
import { mulberry32 } from "../../src/game/rng.ts";
import type { Difficulty, Puzzle } from "../../src/game/types.ts";
import { stableSearchTime } from "../../src/game/search-time.ts";
import { guessTrap } from "../../src/game/long-play.ts";
import { craftPuzzle } from "./generators.ts";
import { legalLater } from "./human-climb.ts";
import { flipBorder } from "./shape-move.ts";

const root = resolve(import.meta.dirname, "../..");
const data = resolve(root, "src/data");
const work = resolve(root, ".polish-build");
const MIN_GAIN = Number(process.env.MIN_GAIN ?? 5);
const STEPS = Number(process.env.STEPS ?? 2500);
const SEEDS = Number(process.env.SEEDS ?? 4);
const PACKS = ["normal", "hard", "ultra"] as const;
/** Fresh boards to craft and climb per slot, besides climbing the current one (SCRATCH=3). */
const SCRATCH = Number(process.env.SCRATCH ?? 0);
/**
 * Region shapes matter to how a board looks at first sight, which ねこ心拍 does not see. The
 * climb values one point of shapeScore (0–1) as SHAPE_W × 100 fun, and a new board must keep
 * shapeScore at least MIN_SHAPE_GAIN above the old one (negative = may lose that much).
 * Shape repair: SHAPE_W=2 MIN_GAIN=-2 MIN_SHAPE_GAIN=0.02 ONLY=hard-12,hard-29 … make
 */
const SHAPE_W = Number(process.env.SHAPE_W ?? 0.3);
const MIN_SHAPE_GAIN = Number(process.env.MIN_SHAPE_GAIN ?? -0.02);
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
/** Only try puzzles whose fun is below this (a second pass on the weakest). */
const BELOW = Number(process.env.BELOW ?? 101);
/**
 * Gentler boards for the start of a chapter: EASE > 0 takes EASE fun points off per unit of
 * search time (src/game/search-time.ts), and a new board must take at most EASE_MAX of the old
 * board's search time. With MIN_GAIN=0 the board keeps its fun and gets quicker to solve.
 *   EASE=0.5 EASE_MAX=0.8 MIN_GAIN=0 ONLY=normal-11,normal-13 … make
 */
const EASE = Number(process.env.EASE ?? 0);
/**
 * Boards players take long on (docs/long-play.md): TRAP_W > 0 values one point of guessTrap
 * (src/game/long-play.ts, 0–1: wrong cats that singles and line locks do not refute) as
 * TRAP_W × 100 fun. Search time is already capped by EASE_MAX, so this changes what kind of
 * hard a board is, not how much.  TRAP_W=0.5 MIN_GAIN=-3 ONLY=normal-21 … make
 */
const TRAP_W = Number(process.env.TRAP_W ?? 0);
// Without EASE, a new board may take at most 20% more search time, so a fun climb does not undo
// a gentle board or move a level far up its chapter.
const EASE_MAX = Number(process.env.EASE_MAX ?? (EASE > 0 ? 0.8 : 1.2));

/** Old normal 1–10 were played by a person and found hard but fun: keep them as they are. */
const PLAYTESTED = new Set(Array.from({ length: 10 }, (_, i) => `normal-${i + 1}`));

type Made = { id: string; from: number; to: number; puzzle: Puzzle };

const command = process.argv[2];
if (command === "make") make();
else if (command === "apply") apply();
else {
  console.error("usage: polish-fun.ts make | apply");
  process.exit(1);
}

function packOf(difficulty: Difficulty): Puzzle[] {
  return (JSON.parse(readFileSync(resolve(data, `puzzles-${difficulty}.json`), "utf8")) as Puzzle[]).sort((a, b) => a.level - b.level);
}

function make() {
  const parts = Number(process.env.PARTS ?? 1);
  const part = Number(process.env.PART ?? 0);
  const all = PACKS.flatMap((difficulty) => packOf(difficulty));
  const taken = new Set(all.map((puzzle) => canonicalKey(puzzle)));
  // 番外 boards (normal-201…) are built to EXTRA_SPEC by scripts/gen/build-extra.ts, not polished here.
  const slots = all.filter((puzzle) => puzzle.level > 5 && puzzle.level < EXTRA_FROM && !PLAYTESTED.has(puzzle.id));
  // Written after every slot, so a worker that dies can be restarted where it stopped.
  const out = resolve(work, `part${part}.json`);
  const made: Made[] = existsSync(out) ? (JSON.parse(readFileSync(out, "utf8")) as Made[]) : [];
  const donePath = resolve(work, `part${part}.done.json`);
  const done = new Set<string>(existsSync(donePath) ? (JSON.parse(readFileSync(donePath, "utf8")) as string[]) : []);
  mkdirSync(work, { recursive: true });
  slots.forEach((slot, index) => {
    if (index % parts !== part || done.has(slot.id) || (ONLY && !ONLY.has(slot.id))) return;
    const spec = specFor(slot.difficulty, slot.level)!;
    const tier = scorePuzzle(slot).tier;
    const minRegion = minRegionFor(slot.difficulty, slot.level);
    const start = scoreHuman(slot).fun;
    if (start >= BELOW) {
      done.add(slot.id);
      return;
    }
    const startShape = shapeScore(slot);
    const startSearch = stableSearchTime(slot, traceHuman(slot, { trials: false }));
    const startTrap = TRAP_W > 0 ? guessTrap(slot) : 0;
    const valueOf = (fun: number, shape: number, search: number, trap = startTrap) => fun + SHAPE_W * 100 * (shape - startShape) - EASE * search + TRAP_W * 100 * (trap - startTrap);
    const keeps = (puzzle: Puzzle, fun: number, shape: number, search: number) =>
      fun >= start + MIN_GAIN &&
      shape >= startShape + MIN_SHAPE_GAIN &&
      search <= startSearch * EASE_MAX &&
      scorePuzzle(puzzle).tier === tier &&
      !taken.has(canonicalKey(puzzle));
    let best: { puzzle: Puzzle; fun: number; value: number } | null = null;
    // Hill-climb region borders. Off-spec boards are allowed on the way (a fresh board starts
    // off spec) but cost 100 per point of spec gap; only boards that meet the spec are kept.
    const climb = (from: Puzzle, seed: number) => {
      const rng = mulberry32(seed);
      const rate = (puzzle: Puzzle) => {
        // A board that needs a trial is rejected anyway, so do not search trials (slow on 11×11).
        const trace = traceHuman(puzzle, { trials: false });
        const scores = scoreHuman(puzzle, trace);
        if (!scores.solved) return null;
        const shape = shapeScore(puzzle);
        const search = scores.search;
        const gap = specGap(scores, spec);
        const trap = TRAP_W > 0 ? guessTrap(puzzle, trace) : startTrap;
        return { fun: scores.fun, shape, search, gap, value: gap * 100 + valueOf(scores.fun, shape, search, trap) };
      };
      let current = from;
      let rated = rate(from);
      if (!rated) return;
      for (let step = 0; step < STEPS; step += 1) {
        const next = flipBorder(current, rng.int(current.regions.length), minRegion);
        if (!next || !legalLater(next, minRegion)) continue;
        const nextRated = rate(next);
        if (!nextRated) continue;
        // Mostly uphill, with a small chance to cross a shallow dip.
        if (nextRated.value >= rated.value || (nextRated.value > rated.value - 5 && rng.next() < 0.08)) {
          current = next;
          rated = nextRated;
          if (rated.gap === 0 && (!best || rated.value > best.value) && keeps(next, rated.fun, rated.shape, rated.search)) best = { puzzle: next, fun: rated.fun, value: rated.value };
        }
      }
    };
    for (let seed = 0; seed < SEEDS; seed += 1) climb(slot, 9_100_000 + index * 101 + seed);
    // Fresh boards of the same size and givens, climbed toward the spec and then toward fun.
    let seed = 9_500_000 + index * 977;
    for (let fresh = 0; fresh < SCRATCH; fresh += 1) {
      let crafted: Puzzle | null = null;
      for (let tries = 0; tries < 200 && !crafted; tries += 1) {
        const made = craftPuzzle({ difficulty: slot.difficulty, size: slot.size, givens: slot.givens.length, minRegion, seed });
        seed += 1;
        if (made && legalLater(made, minRegion) && traceHuman(made, { trials: false }).solved) crafted = made;
      }
      if (!crafted) break;
      climb(crafted, seed);
      seed += 1;
    }
    // `best` is set inside climb(); read it back with its type.
    const found = best as { puzzle: Puzzle; fun: number } | null;
    console.error(`${slot.id} fun ${start} -> ${found ? found.fun : "kept"} (search ${startSearch.toFixed(0)})`);
    if (found) made.push({ id: slot.id, from: start, to: found.fun, puzzle: { ...found.puzzle, id: slot.id, difficulty: slot.difficulty, level: slot.level } });
    done.add(slot.id);
    writeFileSync(out, JSON.stringify(made));
    writeFileSync(donePath, JSON.stringify([...done]));
  });
}

function apply() {
  const made = readdirSync(work)
    .filter((name) => /^part\d+\.json$/.test(name))
    .flatMap((name) => JSON.parse(readFileSync(resolve(work, name), "utf8")) as Made[]);
  if (made.length === 0) throw new Error("run make first");
  const byId = new Map(made.map((item) => [item.id, item]));
  const index = JSON.parse(readFileSync(resolve(data, "catalog-index.json"), "utf8")) as { id: string; hash: string }[];
  const aliases = JSON.parse(readFileSync(resolve(data, "puzzle-aliases.json"), "utf8")) as Record<string, string>;
  const seen = new Set<string>();
  let replaced = 0;
  for (const difficulty of PACKS) {
    const pack = packOf(difficulty).map((puzzle) => {
      const item = byId.get(puzzle.id);
      if (!item || PLAYTESTED.has(puzzle.id)) return puzzle;
      const oldHash = canonicalKey(puzzle);
      const hash = canonicalKey(item.puzzle);
      if (seen.has(hash)) return puzzle;
      seen.add(hash);
      // Keep earlier aliases pointing at the newest board, then alias the board being replaced.
      for (const [from, to] of Object.entries(aliases)) if (to === oldHash) aliases[from] = hash;
      aliases[oldHash] = hash;
      const entry = index.find((meta) => meta.id === puzzle.id);
      if (!entry) throw new Error(`catalog-index.json has no ${puzzle.id}`);
      entry.hash = hash;
      replaced += 1;
      console.log(`${puzzle.id} fun ${item.from} -> ${item.to}`);
      return item.puzzle;
    });
    writeFileSync(resolve(data, `puzzles-${difficulty}.json`), JSON.stringify(pack));
  }
  writeFileSync(resolve(data, "catalog-index.json"), JSON.stringify(index));
  writeFileSync(resolve(data, "puzzle-aliases.json"), `${JSON.stringify(aliases, null, 2)}\n`);
  console.log(`replaced ${replaced}; now run scripts/build-ladder.ts and build-human.ts rescore`);
  if (!existsSync(resolve(data, "ladder.json"))) throw new Error("ladder.json missing");
}
