import type { CSSProperties } from "react";
import { cn } from "../lib/utils.ts";
import type { CatMood } from "../game/cat-mood.ts";
import { catSprite, spriteForMood } from "./cat-sprites.ts";

type CatFaceProps = {
  mood?: CatMood;
  lookX?: number;
  lookY?: number;
  /** @deprecated Use mood="sleep". */
  sleep?: boolean;
  className?: string;
  /** Displayed width hint for the 64/128 srcset. Cells are about 32px. */
  sizes?: string;
};

/** Approved bicolor face. Expressions are sprite swaps plus a small transform. */
export function CatFace({ mood = "calm", lookX = 0, lookY = 0, sleep = false, className, sizes = "32px" }: CatFaceProps) {
  const face: CatMood = sleep ? "sleep" : mood;
  const sprite = catSprite(spriteForMood(face));
  const motion = motionClass(face);
  const style: CSSProperties | undefined =
    face === "look" ? ({ "--look-x": clampUnit(lookX), "--look-y": clampUnit(lookY) } as CSSProperties) : undefined;

  return (
    <img
      src={sprite.src}
      srcSet={sprite.srcSet}
      sizes={sizes}
      alt=""
      aria-hidden="true"
      draggable={false}
      data-mood={face}
      style={style}
      className={cn("cat-face pointer-events-none h-[88%] w-[88%] object-contain select-none", motion, className)}
    />
  );
}

function motionClass(mood: CatMood): string | undefined {
  if (mood === "look") return "cat-look";
  if (mood === "startle") return "cat-startle";
  if (mood === "tilt") return "cat-tilt";
  if (mood === "excited") return "cat-bounce";
  return undefined;
}

function clampUnit(value: number): number {
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
}

export function MarkX({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("h-[42%] w-[42%]", className)}>
      <path d="M18 18 L46 46 M46 18 L18 46" fill="none" stroke="#3d302c" strokeWidth="12" strokeLinecap="round" />
      <path d="M18 18 L46 46 M46 18 L18 46" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

export function PawPrint({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={className} fill="currentColor">
      <ellipse cx="32" cy="42" rx="14" ry="12" />
      <ellipse cx="16" cy="26" rx="7" ry="8" />
      <ellipse cx="28" cy="16" rx="6" ry="7.5" />
      <ellipse cx="42" cy="16" rx="6" ry="7.5" />
      <ellipse cx="52" cy="28" rx="6.5" ry="8" />
    </svg>
  );
}
