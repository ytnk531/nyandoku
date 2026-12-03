export type CatMood = "calm" | "sleep" | "look" | "startle" | "blink" | "smile" | "tilt" | "worry" | "excited" | "drowsy";

export type CatLook = {
  mood: CatMood;
  lookX: number;
  lookY: number;
};

export type CatReaction = {
  mood: "look" | "startle" | "blink" | "smile" | "tilt";
  lookX: number;
  lookY: number;
  until: number;
  /** Bumps when a new reaction replaces the previous one, so the motion restarts. */
  token?: number;
};

/** How long the sprite and the motion stay up. The CSS animation uses the same length. */
export const REACTION_MS = {
  look: 640,
  startle: 360,
  tilt: 560,
  blink: 140,
  smile: 480,
} as const;

/**
 * Idle blinks never interrupt a tap.
 * Look, flinch, and tilt share a rank: the newest tap replaces the previous one.
 * A double tap places a cat through a brief ×, and the look must replace that flinch.
 */
const REACTION_RANK: Record<CatReaction["mood"], number> = {
  blink: 1,
  smile: 1,
  look: 3,
  tilt: 3,
  startle: 3,
};

export function reactionRank(mood: CatReaction["mood"]): number {
  return REACTION_RANK[mood];
}

export function canReplace(current: CatReaction | null, next: CatReaction["mood"], now: number): boolean {
  if (!current || current.until <= now) return true;
  return REACTION_RANK[next] >= REACTION_RANK[current.mood];
}

/**
 * One idle face at a time, at least 900ms apart, first one 2.2s after the last tap.
 * Returns null once every cat's next turn would fall after the 30s drowsy mark.
 */
export function nextIdleAt(
  indexes: readonly number[],
  lastAction: number,
  now: number,
): { index: number; at: number; smile: boolean } | null {
  if (indexes.length === 0) return null;
  const ordered = [...indexes].sort((a, b) => a - b);
  const gap = 900;
  const lead = 2200;
  const period = Math.max(8000, ordered.length * gap);
  let best: { index: number; at: number; smile: boolean } | null = null;
  for (let slot = 0; slot < ordered.length; slot += 1) {
    const index = ordered[slot]!;
    let at = lastAction + lead + slot * gap;
    if (at < now + 20) {
      const steps = Math.ceil((now + 20 - at) / period);
      at += steps * period;
    }
    if (at >= lastAction + 30_000) continue;
    const cycle = Math.floor((at - lastAction) / period);
    const smile = (cycle + slot) % 2 === 0;
    if (!best || at < best.at) best = { index, at, smile };
  }
  return best;
}

const CALM: CatLook = { mood: "calm", lookX: 0, lookY: 0 };

export function lookVector(size: number, from: number, to: number): { x: number; y: number } {
  const dx = (to % size) - (from % size);
  const dy = Math.floor(to / size) - Math.floor(from / size);
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

export function isNear(size: number, from: number, to: number, reach = 2): boolean {
  if (from === to) return false;
  const col = Math.abs((from % size) - (to % size));
  const row = Math.abs(Math.floor(from / size) - Math.floor(to / size));
  return Math.max(row, col) <= reach;
}

export function presentMood(input: {
  given: boolean;
  conflict: boolean;
  oneLeft: boolean;
  celebrate: boolean;
  drowsy: boolean;
  now: number;
  reaction: CatReaction | null;
}): CatLook {
  if (input.given && !input.celebrate) return { mood: "sleep", lookX: 0, lookY: 0 };
  if (input.celebrate) return { mood: "smile", lookX: 0, lookY: 0 };
  if (input.reaction && input.reaction.until > input.now) {
    return { mood: input.reaction.mood, lookX: input.reaction.lookX, lookY: input.reaction.lookY };
  }
  if (input.conflict) return { mood: "worry", lookX: 0, lookY: -0.5 };
  if (input.oneLeft) return { mood: "excited", lookX: 0, lookY: 0 };
  if (input.drowsy) return { mood: "drowsy", lookX: 0, lookY: 1.3 };
  return CALM;
}
