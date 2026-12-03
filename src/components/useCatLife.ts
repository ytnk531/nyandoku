import { useEffect, useRef, useState } from "react";
import { isNear, lookVector, presentMood, type CatLook, type CatReaction } from "../game/cat-mood.ts";

const NEAR = 2;

type UseCatLifeArgs = {
  size: number;
  given: readonly number[];
  awake: readonly number[];
  reduced: boolean;
};

export function useCatLife({ size, given, awake, reduced }: UseCatLifeArgs) {
  const reactions = useRef(new Map<number, CatReaction>());
  const awakeRef = useRef(awake);
  const givenRef = useRef(given);
  const lastAction = useRef(Date.now());
  const lastCycle = useRef(new Map<number, number>());
  const drowsy = useRef(false);
  const [, bump] = useState(0);
  awakeRef.current = awake;
  givenRef.current = given;

  function redraw() {
    bump((value) => value + 1);
  }

  function touch() {
    lastAction.current = Date.now();
    if (!drowsy.current) return;
    drowsy.current = false;
    redraw();
  }

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [index, reaction] of reactions.current) {
        if (reaction.until <= now) {
          reactions.current.delete(index);
          changed = true;
        }
      }
      const idle = now - lastAction.current;
      const sleepy = idle >= 30_000;
      if (drowsy.current !== sleepy) {
        drowsy.current = sleepy;
        changed = true;
      }
      if (!reduced && idle > 2_000 && idle < 30_000) {
        for (const index of awakeRef.current) {
          if (reactions.current.has(index)) continue;
          const phase = (index * 1733) % 8000;
          const cycle = Math.floor((now + phase) / 8000);
          if (lastCycle.current.get(index) === cycle) continue;
          if ((now + phase) % 8000 > 700) continue;
          lastCycle.current.set(index, cycle);
          const smile = (index + cycle) % 2 === 0;
          reactions.current.set(index, {
            mood: smile ? "smile" : "blink",
            lookX: 0,
            lookY: 0,
            until: now + (smile ? 700 : 260),
          });
          changed = true;
        }
      }
      if (changed) redraw();
    }, 400);
    return () => window.clearInterval(id);
  }, [reduced]);

  function noticeCat(index: number, others: readonly number[]) {
    touch();
    if (reduced) return;
    const now = Date.now();
    for (const other of others) {
      if (givenRef.current.includes(other) || other === index) continue;
      const vector = lookVector(size, other, index);
      reactions.current.set(other, { mood: "look", lookX: vector.x, lookY: vector.y, until: now + 1000 });
    }
    redraw();
  }

  function noticeMarks(indexes: readonly number[]) {
    touch();
    if (reduced) return;
    const now = Date.now();
    for (const mark of indexes) {
      for (const cat of awakeRef.current) {
        if (!isNear(size, cat, mark, NEAR)) continue;
        reactions.current.set(cat, { mood: "startle", lookX: 0, lookY: 0, until: now + 420 });
      }
    }
    redraw();
  }

  function noticeUndo() {
    touch();
    if (reduced) return;
    const now = Date.now();
    for (const cat of awakeRef.current) {
      reactions.current.set(cat, { mood: "tilt", lookX: 0, lookY: 0, until: now + 700 });
    }
    redraw();
  }

  function noticeHint(index: number) {
    touch();
    if (reduced) return;
    const now = Date.now();
    for (const cat of awakeRef.current) {
      if (!isNear(size, cat, index, NEAR)) continue;
      const vector = lookVector(size, cat, index);
      reactions.current.set(cat, { mood: "look", lookX: vector.x, lookY: vector.y, until: now + 800 });
    }
    redraw();
  }

  function lookOf(index: number, flags: { conflict: boolean; oneLeft: boolean; celebrate: boolean }): CatLook {
    return presentMood({
      given: given.includes(index),
      conflict: flags.conflict,
      oneLeft: flags.oneLeft,
      celebrate: flags.celebrate,
      drowsy: drowsy.current,
      now: Date.now(),
      reaction: reactions.current.get(index) ?? null,
    });
  }

  return { touch, noticeCat, noticeMarks, noticeUndo, noticeHint, lookOf };
}
