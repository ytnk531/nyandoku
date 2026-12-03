export const CELEBRATION_MS = 2350;
export const REDUCED_CELEBRATION_MS = 900;

const SCALE = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77, 1046.5, 1174.66, 1318.51, 1567.98, 1760];

export function cheerOrder(size: number, cats: readonly number[], origin: number | null): number[] {
  return [...cats].sort((a, b) => {
    if (origin !== null) {
      const da = distance(size, a, origin);
      const db = distance(size, b, origin);
      if (Math.abs(da - db) > 0.001) return da - db;
    }
    return a - b;
  });
}

export function celebrationMarks(count: number, reduced: boolean): {
  hops: number[];
  burstAt: number;
  titleAt: number;
  total: number;
  hopMs: number;
} {
  if (count < 0) count = 0;
  if (reduced) {
    return {
      hops: Array.from({ length: count }, () => 60),
      burstAt: 120,
      titleAt: 240,
      total: REDUCED_CELEBRATION_MS,
      hopMs: 0,
    };
  }
  const hold = 200;
  const span = 820;
  const hops =
    count <= 1 ? [hold] : Array.from({ length: count }, (_, index) => Math.round(hold + (span * index) / (count - 1)));
  const last = hops[hops.length - 1] ?? hold;
  const burstAt = last + 50;
  return {
    hops,
    burstAt,
    titleAt: Math.min(1620, burstAt + 280),
    total: CELEBRATION_MS,
    hopMs: 320,
  };
}

/** One rising pitch per cat. The last note is the top of the run. */
export function risingNotes(count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [SCALE[5] ?? 880];
  const notes: number[] = [];
  let previous = -1;
  for (let index = 0; index < count; index += 1) {
    let pos = Math.round((index / (count - 1)) * (SCALE.length - 1));
    const latest = SCALE.length - (count - index);
    if (pos < previous + 1) pos = previous + 1;
    if (pos > latest) pos = latest;
    notes.push(SCALE[pos] ?? 880);
    previous = pos;
  }
  return notes;
}

function distance(size: number, from: number, to: number): number {
  return Math.hypot(Math.floor(from / size) - Math.floor(to / size), (from % size) - (to % size));
}
