import { risingNotes } from "./celebrate.ts";

type AudioCtor = typeof AudioContext;

let shared: AudioContext | null = null;
let gestured = false;

export function noteGesture(): void {
  gestured = true;
}

function ctor(): AudioCtor | null {
  if (typeof window === "undefined") return null;
  const webkit = (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
  return window.AudioContext ?? webkit ?? null;
}

function audio(): AudioContext | null {
  const Ctor = ctor();
  if (!Ctor) return null;
  shared ??= new Ctor();
  return shared;
}

export function primeCheerAudio(): void {
  noteGesture();
  const ctx = audio();
  if (ctx && ctx.state !== "running") void ctx.resume();
}

export function startCheer(hops: readonly number[], reduced: boolean): { stop: () => void } {
  const ctx = audio();
  if (!ctx) return { stop() {} };
  void ctx.resume();
  const notes = risingNotes(hops.length);
  const start = ctx.currentTime + 0.03;
  const oscs: OscillatorNode[] = [];
  if (reduced) {
    pluck(ctx, notes[notes.length - 1] ?? 880, start + 0.05, 0.28, 0.08, oscs);
  } else {
    hops.forEach((ms, index) => {
      const last = index === hops.length - 1;
      pluck(ctx, notes[index] ?? 523, start + ms / 1000, last ? 0.42 : 0.18, last ? 0.16 : 0.11, oscs);
    });
  }
  return {
    stop() {
      for (const osc of oscs) {
        try {
          osc.stop();
        } catch {
          /* The note already ended. */
        }
      }
    },
  };
}

/** A soft two-note chime for a ひらめき: higher and shorter than the clear cheer. */
export function ahaChime(): void {
  const ctx = audio();
  if (!ctx || !gestured) return;
  void ctx.resume();
  const start = ctx.currentTime + 0.02;
  const oscs: OscillatorNode[] = [];
  pluck(ctx, 1318.5, start, 0.12, 0.06, oscs);
  pluck(ctx, 1760, start + 0.09, 0.22, 0.07, oscs);
}

/**
 * A tiny, quiet "nya" when a cat is placed: a buzzy tone whose pitch and brightness rise and fall,
 * like a mouth opening and closing. `variant` (the cell) shifts the pitch a little, so a row of
 * cats does not sound like one sample on repeat. Plays only after a tap (browsers block audio before).
 */
export function meow(variant = 0): void {
  const ctx = audio();
  if (!ctx || !gestured) return;
  void ctx.resume();
  const t = ctx.currentTime + 0.01;
  const base = 620 * 2 ** ((((variant * 7) % 5) - 2) / 24);
  const length = 0.26;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(base * 0.78, t);
  osc.frequency.exponentialRampToValueAtTime(base * 1.12, t + length * 0.35);
  osc.frequency.exponentialRampToValueAtTime(base * 0.7, t + length);
  filter.type = "lowpass";
  filter.Q.value = 6;
  filter.frequency.setValueAtTime(900, t);
  filter.frequency.exponentialRampToValueAtTime(2600, t + length * 0.35);
  filter.frequency.exponentialRampToValueAtTime(700, t + length);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.035, t + 0.03);
  gain.gain.setValueAtTime(0.035, t + length * 0.5);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

export function armVibration(hops: readonly number[]): void {
  if (!gestured || typeof navigator === "undefined" || !navigator.vibrate || hops.length === 0) return;
  const pattern: number[] = [];
  let previous = 0;
  for (const hop of hops) {
    const wait = Math.max(0, hop - previous - (pattern.length === 0 ? 0 : 12));
    if (pattern.length === 0) pattern.push(0);
    pattern.push(wait, 12);
    previous = hop;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    /* The device refused the vibration. */
  }
}

export function cancelVibration(): void {
  try {
    navigator.vibrate?.(0);
  } catch {
    /* Ignore. */
  }
}

function pluck(ctx: AudioContext, frequency: number, time: number, duration: number, peak: number, oscs: OscillatorNode[]) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(frequency, time);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * 0.97), time + duration);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(peak, time + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + duration + 0.02);
  oscs.push(osc);
}
