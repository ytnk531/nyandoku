import { useId } from "react";
import { cn } from "../lib/utils.ts";
import type { CatMood } from "../game/cat-mood.ts";
import {
  CAT_SILHOUETTE,
  CREAM,
  EAR,
  FUR,
  INK,
  IRIS,
  LEFT_EYE,
  MOUTH_CALM,
  NOSE,
  PINK_LEFT,
  PINK_RIGHT,
  PUPIL,
  RIGHT_EYE,
  WHITE_BLAZE,
  WHISKER_PATHS,
} from "./cat-art.ts";

type CatFaceProps = {
  mood?: CatMood;
  lookX?: number;
  lookY?: number;
  /** @deprecated Use mood="sleep". */
  sleep?: boolean;
  className?: string;
};

/** Original bicolor face, drawn to the reference: wide head, small round ears, big dark pupils. */
export function CatFace({ mood = "calm", lookX = 0, lookY = 0, sleep = false, className }: CatFaceProps) {
  const clipId = useId().replace(/:/g, "");
  const face: CatMood = sleep ? "sleep" : mood;
  const shut = face === "sleep" || face === "blink";
  const smile = face === "smile" || face === "excited";
  const drowsy = face === "drowsy";
  const startle = face === "startle";
  const worry = face === "worry";
  const open = shut ? 0 : drowsy ? 0.62 : startle ? 1.06 : 1;
  const look = face === "look" ? clampLook(lookX, lookY) : face === "worry" ? { x: 0, y: -0.28 } : { x: 0, y: 0 };

  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" data-mood={face} className={cn("cat-face h-[88%] w-[88%]", face === "tilt" && "cat-tilt", className)}>
      <defs>
        <clipPath id={clipId}>
          <path d={CAT_SILHOUETTE} />
        </clipPath>
      </defs>
      <path d={CAT_SILHOUETTE} fill={FUR} />
      <g clipPath={`url(#${clipId})`}>
        <path d={WHITE_BLAZE} fill={CREAM} />
        <g className={startle ? "cat-ear cat-ear-left" : undefined}>
          <path d={PINK_LEFT} fill={EAR} />
        </g>
        <g className={startle ? "cat-ear cat-ear-right" : undefined}>
          <path d={PINK_RIGHT} fill={EAR} />
        </g>
        {!shut && !smile ? (
          <>
            <RoundEye eye={LEFT_EYE} open={open} look={look} />
            <RoundEye eye={RIGHT_EYE} open={open} look={look} />
          </>
        ) : (
          <ClosedEyes happy={smile} />
        )}
        {worry ? (
          <g fill="none" stroke="#fff6ee" strokeWidth="1.35" strokeLinecap="round">
            <path d="M16.6 28.2 Q20.2 26.8 23.4 28.6" />
            <path d="M47.4 28.2 Q43.8 26.8 40.6 28.6" />
          </g>
        ) : null}
        {smile ? (
          <>
            <ellipse cx="16.5" cy="44.2" rx="2.1" ry="1.25" fill={EAR} opacity="0.9" />
            <ellipse cx="47.6" cy="44" rx="2.1" ry="1.25" fill={EAR} opacity="0.9" />
          </>
        ) : null}
        <ellipse cx="32.05" cy="43.05" rx="2.25" ry="1.3" fill={NOSE} />
        {smile ? null : <path d="M32.05 44.2 V45.45" fill="none" stroke={INK} strokeWidth="1.05" strokeLinecap="round" />}
        <path d={mouthPath(face)} fill="none" stroke={INK} strokeWidth="1.35" strokeLinecap="round" />
      </g>
      <g fill="none" stroke="#5a4036" strokeWidth="0.7" strokeLinecap="round">
        {WHISKER_PATHS.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <path d={CAT_SILHOUETTE} fill="none" stroke={INK} strokeWidth="1.7" strokeLinejoin="round" />
      {face === "excited" ? <path d="M54 20.5 l1 2 2 1 -2 1 -1 2 -1 -2 -2 -1 2 -1 Z" fill="#fff4b8" /> : null}
      {face === "sleep" ? (
        <g className="cat-zzz" fill={INK} fontFamily="ui-sans-serif, sans-serif" fontWeight="700">
          <text x="50" y="14" fontSize="4.2">
            z
          </text>
          <text x="55" y="10" fontSize="5.2">
            z
          </text>
        </g>
      ) : null}
    </svg>
  );
}

function RoundEye({ eye, open, look }: { eye: { cx: number; cy: number; r: number }; open: number; look: { x: number; y: number } }) {
  const pupil = eye.r * 0.8;
  return (
    <g style={{ transform: `translate(${eye.cx}px, ${eye.cy}px) scale(${open === 1.06 ? 1.06 : 1}, ${open || 1})` }}>
      <circle r={eye.r} fill={IRIS} />
      <circle className="cat-pupil" r={pupil} cy="0.22" fill={PUPIL} style={{ transform: `translate(${look.x}px, ${look.y}px)` }} />
      <circle r="1.05" fill="#fffdf8" style={{ transform: `translate(${look.x - 0.35}px, ${look.y - 1.15}px)` }} />
    </g>
  );
}

function ClosedEyes({ happy }: { happy: boolean }) {
  const lift = happy ? -1.6 : 2.4;
  return (
    <g fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round">
      <path d={`M16.6 ${37.4 + (happy ? 1.2 : 0)} Q21.3 ${37.4 + lift} 26 ${37.4 + (happy ? 1.2 : 0)}`} />
      <path d={`M38 ${37.4 + (happy ? 1.2 : 0)} Q42.7 ${37.4 + lift} 47.4 ${37.4 + (happy ? 1.2 : 0)}`} />
    </g>
  );
}

function mouthPath(mood: CatMood): string {
  if (mood === "smile" || mood === "excited") return "M25.6 46.2 Q29.2 51.2 32.05 45.4 Q34.9 51.2 38.5 46.2";
  if (mood === "worry") return "M28.2 48.2 Q32.05 45.6 35.9 48.2";
  if (mood === "sleep" || mood === "drowsy") return "M28.4 46.8 Q32.05 48.8 35.7 46.8";
  if (mood === "startle") return "M29.4 46.5 Q32.05 48.9 34.7 46.5";
  return MOUTH_CALM;
}

function clampLook(x: number, y: number): { x: number; y: number } {
  const length = Math.hypot(x, y);
  if (length <= 0.55) return { x, y };
  const scale = 0.55 / length;
  return { x: x * scale, y: y * scale };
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
