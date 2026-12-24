import { STORAGE_KEY } from "../env.ts";
import { readItem } from "../local-store.ts";

/**
 * Sound and touch for ねこの裏口, all made on the spot (no files). Both follow the switches in
 * にゃんどく's settings, which this page reads and never writes.
 */
function wants(): { sound: boolean; vibrate: boolean } {
  try {
    const settings = (JSON.parse(readItem(STORAGE_KEY) ?? "{}") as { settings?: { sound?: unknown; vibrate?: unknown } } | null)?.settings;
    return { sound: settings?.sound !== false, vibrate: settings?.vibrate !== false };
  } catch {
    return { sound: true, vibrate: true };
  }
}
let on = { sound: true, vibrate: true };
let ctx: AudioContext | null = null;
export function readSwitches() {
  on = wants();
}
/** Browsers let sound start only inside a tap. */
export function wake() {
  if (!on.sound) return;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  ctx ??= new Ctor();
  if (ctx.state !== "running") void ctx.resume();
}

function note(freq: number, at: number, length: number, peak: number, type: OscillatorType = "sine", to = freq * 0.97) {
  if (!ctx) return;
  const start = ctx.currentTime + 0.005 + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + length);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}
function noise(length: number, peak: number, from: number, to: number) {
  if (!ctx) return;
  const start = ctx.currentTime + 0.005;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let at = 0; at < data.length; at += 1) data[at] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  source.buffer = buffer;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(from, start);
  filter.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(peak, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(start);
}
const buzz = (pattern: number | number[]) => {
  if (!on.vibrate) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // The device said no.
  }
};
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98, 1760];

export type Sound = "mark" | "erase" | "put" | "step" | "flag" | "open" | "spread" | "boom" | "water" | "wood" | "line" | "no";
/** `pitch` walks up the scale, so a stroke across the board sounds like a run of notes. */
export function play(sound: Sound, pitch = 0) {
  const high = SCALE[Math.abs(pitch) % SCALE.length]!;
  if (sound === "put" || sound === "step" || sound === "flag" || sound === "wood") buzz(8);
  if (sound === "boom") buzz([0, 60, 40, 120]);
  if (sound === "line") buzz([0, 10, 50, 10]);
  if (!on.sound || !ctx) return;
  if (sound === "mark") note(420, 0, 0.05, 0.035, "triangle", 300);
  else if (sound === "erase") note(300, 0, 0.07, 0.035, "triangle", 180);
  else if (sound === "put") note(660, 0, 0.12, 0.07, "sine", 880);
  else if (sound === "step") note(high, 0, 0.11, 0.055, "triangle");
  else if (sound === "flag") {
    note(784, 0, 0.07, 0.05, "triangle", 740);
    note(988, 0.05, 0.09, 0.045, "triangle", 960);
  } else if (sound === "open") note(520, 0, 0.09, 0.05, "sine", 390);
  else if (sound === "spread") for (let at = 0; at < 5; at += 1) note(SCALE[at]!, at * 0.045, 0.12, 0.045);
  else if (sound === "boom") {
    noise(0.5, 0.35, 900, 60);
    note(110, 0, 0.45, 0.2, "sine", 40);
  } else if (sound === "water") note(260 + (Math.abs(pitch) % 8) * 40, 0, 0.16, 0.07, "sine", 520 + (Math.abs(pitch) % 8) * 40);
  else if (sound === "wood") note(230, 0, 0.08, 0.13, "triangle", 150);
  else if (sound === "line") {
    note(1318.5, 0, 0.14, 0.05);
    note(1760, 0.08, 0.24, 0.055);
  } else note(190, 0, 0.13, 0.07, "square", 140);
}
/** The clear: one rising note per step of the wave over the board, then a chord. */
export function cheer(steps: number, every: number) {
  buzz([0, 14, 90, 14, 90, 14, 90, 40]);
  if (!on.sound || !ctx) return;
  for (let at = 0; at < steps; at += 1) note(SCALE[Math.round((at / Math.max(1, steps - 1)) * (SCALE.length - 1))]!, (at * every) / 1000, 0.2, 0.08);
  for (const freq of [1046.5, 1318.5, 1568]) note(freq, (steps * every) / 1000 + 0.05, 0.7, 0.055);
}
