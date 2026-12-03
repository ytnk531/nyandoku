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
};

const CALM: CatLook = { mood: "calm", lookX: 0, lookY: 0 };

export function lookVector(size: number, from: number, to: number): { x: number; y: number } {
  const dx = (to % size) - (from % size);
  const dy = Math.floor(to / size) - Math.floor(from / size);
  const length = Math.hypot(dx, dy) || 1;
  return { x: (dx / length) * 0.7, y: (dy / length) * 0.7 };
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
