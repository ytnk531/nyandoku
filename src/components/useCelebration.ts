import { useEffect, useRef, useState } from "react";
import { celebrationMarks } from "../game/celebrate.ts";
import { armVibration, cancelVibration, startCheer } from "../game/cheer-audio.ts";

type UseCelebrationArgs = {
  playing: boolean;
  count: number;
  sound: boolean;
  vibrate: boolean;
  reduced: boolean;
  nonce?: number;
  onDone: () => void;
};

export function useCelebration({ playing, count, sound, vibrate, reduced, nonce = 0, onDone }: UseCelebrationArgs) {
  const onDoneRef = useRef(onDone);
  const stopped = useRef(false);
  const [elapsed, setElapsed] = useState(0);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!playing) {
      setElapsed(0);
      return;
    }
    stopped.current = false;
    const marks = celebrationMarks(count, reduced);
    const audio = sound ? startCheer(marks.hops, reduced) : null;
    if (vibrate && !reduced) armVibration(marks.hops);
    const started = performance.now();
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      if (stopped.current) return;
      const next = now - started;
      if (next - last >= 40 || next >= marks.total) {
        last = next;
        setElapsed(next);
      }
      if (next >= marks.total) {
        onDoneRef.current();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      stopped.current = true;
      cancelAnimationFrame(frame);
      audio?.stop();
      cancelVibration();
    };
  }, [playing, count, sound, vibrate, reduced, nonce]);

  function skip() {
    if (!playing || stopped.current) return;
    stopped.current = true;
    cancelVibration();
    onDoneRef.current();
  }

  return { elapsed, skip };
}
