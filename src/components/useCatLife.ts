import { useEffect, useRef, useState } from "react";
import {
  REACTION_MS,
  canReplace,
  isNear,
  lookVector,
  nextIdleAt,
  presentMood,
  type CatLook,
  type CatReaction,
} from "../game/cat-mood.ts";

const NEAR = 2;

type UseCatLifeArgs = {
  size: number;
  given: readonly number[];
  awake: readonly number[];
  reduced: boolean;
};

type LiveReaction = CatReaction & { token: number };

/**
 * Reactions start in the same turn as the tap (no poll).
 * A higher or equal rank replaces what is playing and restarts its motion.
 * Idle blinks wait their own turn and never overlap a tap reaction.
 */
export function useCatLife({ size, given, awake, reduced }: UseCatLifeArgs) {
  const reactions = useRef(new Map<number, LiveReaction>());
  const timers = useRef(new Map<number, number>());
  const token = useRef(1);
  const awakeRef = useRef(awake);
  const givenRef = useRef(given);
  const sizeRef = useRef(size);
  const reducedRef = useRef(reduced);
  const lastAction = useRef(Date.now());
  const idleTimer = useRef(0);
  const drowsyTimer = useRef(0);
  const drowsy = useRef(false);
  const [, bump] = useState(0);
  awakeRef.current = awake;
  givenRef.current = given;
  sizeRef.current = size;
  reducedRef.current = reduced;

  function redraw() {
    bump((value) => value + 1);
  }

  function clearIdleTimers() {
    window.clearTimeout(idleTimer.current);
    window.clearTimeout(drowsyTimer.current);
    idleTimer.current = 0;
    drowsyTimer.current = 0;
  }

  function scheduleIdle() {
    clearIdleTimers();
    if (reducedRef.current) return;
    const started = lastAction.current;
    const now = Date.now();
    drowsyTimer.current = window.setTimeout(() => {
      if (lastAction.current !== started) return;
      drowsy.current = true;
      redraw();
    }, Math.max(0, started + 30_000 - now));

    const due = nextIdleAt(awakeRef.current, started, now);
    if (!due) return;
    idleTimer.current = window.setTimeout(() => {
      if (reducedRef.current || lastAction.current !== started) return;
      const stamp = Date.now();
      if (stamp - started < 30_000 && !reactions.current.has(due.index) && awakeRef.current.includes(due.index)) {
        begin(due.index, due.smile ? "smile" : "blink", 0, 0, stamp);
        redraw();
      }
      scheduleIdle();
    }, Math.max(0, due.at - now));
  }

  function arm(index: number, reaction: LiveReaction) {
    const previous = timers.current.get(index);
    if (previous) window.clearTimeout(previous);
    const delay = Math.max(0, reaction.until - Date.now());
    const id = window.setTimeout(() => {
      const current = reactions.current.get(index);
      if (!current || current.token !== reaction.token) return;
      reactions.current.delete(index);
      timers.current.delete(index);
      redraw();
    }, delay);
    timers.current.set(index, id);
  }

  function begin(index: number, mood: CatReaction["mood"], lookX: number, lookY: number, now = Date.now()) {
    const current = reactions.current.get(index) ?? null;
    if (!canReplace(current, mood, now)) return false;
    const reaction: LiveReaction = {
      mood,
      lookX,
      lookY,
      until: now + REACTION_MS[mood],
      token: token.current++,
    };
    reactions.current.set(index, reaction);
    arm(index, reaction);
    return true;
  }

  function wake() {
    lastAction.current = Date.now();
    const wasDrowsy = drowsy.current;
    drowsy.current = false;
    scheduleIdle();
    if (wasDrowsy) redraw();
  }

  useEffect(() => {
    scheduleIdle();
    return () => {
      clearIdleTimers();
    };
    // Reschedule when the set of awake cats changes. Tap handlers also call wake().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awake.join(","), reduced]);

  useEffect(() => {
    const live = timers.current;
    const current = reactions.current;
    return () => {
      for (const id of live.values()) window.clearTimeout(id);
      live.clear();
      current.clear();
    };
  }, []);

  function noticeCat(index: number, others: readonly number[]) {
    wake();
    if (reducedRef.current) return;
    const now = Date.now();
    for (const other of others) {
      if (givenRef.current.includes(other) || other === index) continue;
      if (!isNear(sizeRef.current, other, index, NEAR)) continue;
      const vector = lookVector(sizeRef.current, other, index);
      begin(other, "look", vector.x, vector.y, now);
    }
    redraw();
  }

  function noticeMarks(indexes: readonly number[]) {
    wake();
    if (reducedRef.current) return;
    const now = Date.now();
    for (const mark of indexes) {
      for (const cat of awakeRef.current) {
        if (!isNear(sizeRef.current, cat, mark, NEAR)) continue;
        begin(cat, "startle", 0, 0, now);
      }
    }
    redraw();
  }

  function noticeUndo() {
    wake();
    if (reducedRef.current) return;
    const now = Date.now();
    for (const cat of awakeRef.current) begin(cat, "tilt", 0, 0, now);
    redraw();
  }

  function noticeHint(index: number) {
    wake();
    if (reducedRef.current) return;
    const now = Date.now();
    for (const cat of awakeRef.current) {
      if (!isNear(sizeRef.current, cat, index, NEAR)) continue;
      const vector = lookVector(sizeRef.current, cat, index);
      begin(cat, "look", vector.x, vector.y, now);
    }
    redraw();
  }

  function lookOf(index: number, flags: { conflict: boolean; oneLeft: boolean; celebrate: boolean }): CatLook & { replay: number } {
    const now = Date.now();
    const reaction = reactions.current.get(index) ?? null;
    const look = presentMood({
      given: given.includes(index),
      conflict: flags.conflict,
      oneLeft: flags.oneLeft,
      celebrate: flags.celebrate,
      drowsy: drowsy.current,
      now,
      reaction,
    });
    const replay = reaction && reaction.until > now && reaction.mood === look.mood ? reaction.token : 0;
    return { ...look, replay };
  }

  return { touch: wake, noticeCat, noticeMarks, noticeUndo, noticeHint, lookOf };
}
