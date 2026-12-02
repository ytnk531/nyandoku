import { canonicalKey } from "./canonical.ts";
import { generateRepaired, generateUnique, nudgePuzzle, type GenerateSpec } from "./generate.ts";
import { polishPuzzle } from "./polish.ts";
import { mulberry32 } from "./rng.ts";
import { ratePuzzle, TIER_RANK, type Rating, type Tier } from "./rate.ts";
import type { Difficulty, Puzzle } from "./types.ts";

export type SearchRequest = {
  size: number;
  tier: Exclude<Tier, "unsolved">;
  count: number;
  seed: number;
  givens: number;
  difficulty: Difficulty;
  /** Shared with other batches so rotations are not emitted twice. */
  seen?: Set<string>;
  /** How many region edits to try when the first board is the wrong tier. */
  adjust?: number;
  maxAttempts?: number;
  onProgress?: (info: { found: number; attempts: number; elapsedMs: number }) => void;
};

export type FoundPuzzle = {
  puzzle: Puzzle;
  rating: Rating;
};

export function searchPuzzles(request: SearchRequest): FoundPuzzle[] {
  const seen = request.seen ?? new Set<string>();
  const found: FoundPuzzle[] = [];
  const spec: GenerateSpec = {
    difficulty: request.difficulty,
    size: request.size,
    givens: request.givens,
    style: "skew",
    minRegion: 1,
    maxRegion: request.size * request.size,
  };
  const adjust = request.adjust ?? 4;
  const limit = request.maxAttempts ?? 400_000;
  let seed = request.seed >>> 0;
  let attempts = 0;
  const started = Date.now();
  while (found.length < request.count && attempts < limit) {
    attempts += 1;
    const attemptSeed = seed;
    seed = (seed + 1) >>> 0;
    const raw = request.tier === "nested" ? generateRepaired(spec, attemptSeed) : generateUnique(spec, attemptSeed);
    if (!raw) {
      if (attempts % 2500 === 0) request.onProgress?.({ found: found.length, attempts, elapsedMs: Date.now() - started });
      continue;
    }
    const rng = mulberry32((attemptSeed ^ 0x9e3779b9) >>> 0);
    const fitted = request.tier === "nested"
      ? exactTier(raw, request.tier)
      : fitTier(raw, request.tier, rng, adjust);
    if (!fitted) continue;
    const puzzle = request.tier === "singles" ? fitted.puzzle : polishPuzzle(fitted.puzzle, request.tier, rng);
    const key = canonicalKey(puzzle);
    if (seen.has(key)) continue;
    seen.add(key);
    const rating = puzzle === fitted.puzzle ? fitted.rating : ratePuzzle(puzzle);
    if (rating.tier !== request.tier) continue;
    found.push({ puzzle, rating });
    request.onProgress?.({ found: found.length, attempts, elapsedMs: Date.now() - started });
  }
  return found;
}

function exactTier(puzzle: Puzzle, tier: Exclude<Tier, "unsolved">): FoundPuzzle | null {
  const rating = ratePuzzle(puzzle);
  return rating.tier === tier ? { puzzle, rating } : null;
}

export function fitTier(puzzle: Puzzle, tier: Exclude<Tier, "unsolved">, rng: ReturnType<typeof mulberry32>, rounds: number): FoundPuzzle | null {
  let current = puzzle;
  let rating = ratePuzzle(current);
  if (rating.tier === tier) return { puzzle: current, rating };
  const target = TIER_RANK[tier];
  let bestDistance = Math.abs(TIER_RANK[rating.tier] - target);
  for (let round = 0; round < rounds && bestDistance > 0; round += 1) {
    const nudged = nudgePuzzle(current, rng);
    if (!nudged) break;
    const next = ratePuzzle(nudged);
    if (next.tier === tier) return { puzzle: nudged, rating: next };
    const distance = Math.abs(TIER_RANK[next.tier] - target);
    if (next.tier !== "unsolved" && distance < bestDistance) {
      current = nudged;
      rating = next;
      bestDistance = distance;
    }
  }
  return null;
}

export function acceptPuzzle(puzzle: Puzzle, seen: Set<string>): Rating | null {
  const rating = ratePuzzle(puzzle);
  if (!rating.solved) return null;
  const key = canonicalKey(puzzle);
  if (seen.has(key)) return null;
  seen.add(key);
  return rating;
}
