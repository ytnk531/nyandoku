import type { CSSProperties } from "react";
import { accessoryById, accessorySrc, type Equipped } from "../game/accessories.ts";
import { placeAccessory } from "../game/placement.ts";
import { REACTION_MS, type CatMood } from "../game/cat-mood.ts";
import { cn } from "../lib/utils.ts";
import { useAvatarLook } from "./AvatarContext.tsx";
import { catSprite, spriteForMood } from "./cat-sprites.ts";
import { useReducedMotion } from "./useReducedMotion.ts";

type CatFaceProps = {
  mood?: CatMood;
  lookX?: number;
  lookY?: number;
  /** Changes when a tap restarts the same motion, so the animation plays again. */
  replay?: number;
  hop?: boolean;
  /** Shift this face without changing its sprite. Used by the conflict samples. */
  lean?: boolean;
  /** @deprecated Use mood="sleep". */
  sleep?: boolean;
  className?: string;
  /** Displayed width hint for the 64/128 srcset. Cells are about 32px. */
  sizes?: string;
  /** Overrides the selected avatar. The debug sheet draws every cat this way. */
  avatar?: string;
  /** Overrides what is worn. The board, the room, and the clear card leave this unset. */
  equipped?: Equipped;
};

/** Approved bicolor face. The sprite and the motion start on the same frame. */
export function CatFace({ mood = "calm", lookX = 0, lookY = 0, replay = 0, hop = false, lean = false, sleep = false, className, sizes = "32px", avatar, equipped }: CatFaceProps) {
  const face: CatMood = sleep ? "sleep" : mood;
  const look = useAvatarLook();
  const cat = avatar ?? look.avatar;
  const wornItems = equipped ?? look.equipped;
  const spriteName = spriteForMood(face);
  const sprite = catSprite(spriteName, cat);
  const worn = [wornItems.head, wornItems.face, wornItems.neck].filter((id): id is string => Boolean(id));
  const looking = face === "look" || lean;
  const motion = motionClass(face, looking);
  const replayKey = replay > 0 && (face === "startle" || face === "tilt") ? replay : undefined;
  const duration = face === "startle" ? REACTION_MS.startle : face === "tilt" ? REACTION_MS.tilt : undefined;
  const style: CSSProperties = {
    ...(looking ? { "--look-x": clampUnit(lookX), "--look-y": clampUnit(lookY) } : {}),
    ...(duration ? { animationDuration: `${duration}ms` } : {}),
  };

  return (
    <span key={replayKey} data-mood={face} style={style} className={cn("cat-slot pointer-events-none inline-flex h-[72%] w-[72%] items-center justify-center", motion, hop && "cat-hop", className)}>
      <img src={sprite.src} srcSet={sprite.srcSet} sizes={sizes} alt="" aria-hidden="true" draggable={false} data-avatar={cat} data-testid="cat-sprite" data-sprite={spriteName} className="h-full w-full object-contain select-none" />
      {worn.map((id) => {
        const box = placeAccessory(id, cat, spriteName);
        if (!box || !accessoryById(id)) return null;
        const strong = cat === "kuro" && id === "glasses";
        return (
          <img
            key={id}
            src={accessorySrc(id)}
            alt=""
            aria-hidden="true"
            draggable={false}
            data-testid="accessory"
            data-item={id}
            data-outline={strong ? "strong" : "soft"}
            className="cat-accessory pointer-events-none absolute max-w-none select-none"
            style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%` }}
          />
        );
      })}
    </span>
  );
}

function motionClass(mood: CatMood, looking: boolean): string | undefined {
  if (mood === "startle") return "cat-startle";
  if (mood === "tilt") return "cat-tilt";
  if (mood === "excited") return "cat-bounce";
  if (looking) return "cat-look";
  return undefined;
}

function clampUnit(value: number): number {
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
}

/** Small drop kept inside the cell. Still when the player prefers reduced motion. */
export function SweatDrop() {
  const reduced = useReducedMotion();
  return (
    <svg
      viewBox="0 0 16 20"
      aria-hidden="true"
      data-testid="sweat"
      data-sweat="true"
      className={cn("pointer-events-none absolute top-[6%] right-[8%] h-[22%] w-[16%]", !reduced && "cat-sweat")}
    >
      <path d="M8 1.2 C8 1.2 2.2 9 2.2 12.2 a5.8 5.8 0 0 0 11.6 0 C13.8 9 8 1.2 8 1.2Z" fill="#b9e4f2" stroke="#5c3d32" strokeWidth="1.4" />
    </svg>
  );
}

export function MarkX({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("mark-x h-[64%] w-[64%]", className)}>
      <path d="M15 15 L49 49 M49 15 L15 49" fill="none" stroke="#f2ffff" strokeWidth="14" strokeLinecap="round" />
    </svg>
  );
}

export function Niboshi({ className, filled }: { className?: string; filled: boolean }) {
  const body = filled ? "#f6af23" : "#c4bbb4";
  return (
    <svg viewBox="0 0 52 24" aria-hidden="true" data-testid="life-heart" data-filled={filled ? "true" : "false"} className={cn("h-9 w-16", className)} opacity={filled ? 1 : 0.4}>
      <path d="M6 12c1.2-5 8-8 18-7.2 6 .5 11 2.4 14 4.2-3 2-8 4.6-14 5.2C14 15.2 7.2 17 6 12Z" fill={body} />
      <path d="M37 12.2 50 5.2l-6.2 7 6.2 6.6-13-6.6Z" fill={body} />
      <circle cx="14" cy="10.5" r="1.3" fill={filled ? "#6a4524" : "#8d847c"} />
      <path d="M20 8.2c3 .2 6 .8 8 1.6" fill="none" stroke="#fff6df" strokeWidth="1.2" strokeLinecap="round" opacity={filled ? 0.8 : 0.35} />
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
