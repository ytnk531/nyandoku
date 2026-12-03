import { cn } from "../lib/utils.ts";
import type { CatMood } from "../game/cat-mood.ts";

type CatFaceProps = {
  mood?: CatMood;
  lookX?: number;
  lookY?: number;
  /** @deprecated Use mood="sleep". Kept so older call sites stay readable. */
  sleep?: boolean;
  className?: string;
};

const FUR = "#1c1c1c";
const INK = "#6a3d28";
const CREAM = "#fffdf8";
const EAR = "#f4b7c6";
const EYE = "#c6de6b";
const NOSE = "#f4a3b6";

/** Original bicolor cat. The face is split into parts so the expression can change. */
export function CatFace({ mood = "calm", lookX = 0, lookY = 0, sleep = false, className }: CatFaceProps) {
  const face: CatMood = sleep ? "sleep" : mood;
  const shut = face === "sleep" || face === "blink";
  const drowsy = face === "drowsy";
  const startle = face === "startle";
  const smile = face === "smile" || face === "excited";
  const worry = face === "worry";
  const open = shut ? 0.08 : drowsy ? 0.58 : startle ? 1.16 : 1;
  const pupil = startle ? 2.1 : 2.9;
  const px = face === "look" ? lookX : 0;
  const py = face === "look" ? lookY : drowsy ? lookY : worry ? -0.4 : 0;

  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      data-mood={face}
      className={cn("cat-face h-[84%] w-[84%]", face === "tilt" && "cat-tilt", className)}
    >
      <g className={startle ? "cat-ear cat-ear-left" : undefined}>
        <path d="M14 33 L18 8 L33 28 Z" fill={FUR} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M18 26 L20.5 15 L28 26 Z" fill={EAR} />
      </g>
      <g className={startle ? "cat-ear cat-ear-right" : undefined}>
        <path d="M50 34 L49 6 L33 28 Z" fill={FUR} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M46 26 L45 14 L37 26 Z" fill={EAR} />
      </g>
      <circle cx="32" cy="38" r="19" fill={FUR} stroke={INK} strokeWidth="2.6" />
      <path
        d="M32 20 C28 27 19 34 18 45 C17 54 27 58 33 56 C42 59 47 51 45 42 C43 32 38 26 35 19 Z"
        fill={CREAM}
      />
      <Eye cx={22.5} cy={35.5} r={7} open={open} pupil={pupil} lookX={px} lookY={py} />
      <Eye cx={41.5} cy={35} r={6.5} open={open} pupil={pupil - 0.15} lookX={px} lookY={py} />
      {shut ? (
        <>
          <path d="M16 36 q6.5 5 13 0" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M35.5 35.5 q6 5 12 0" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
        </>
      ) : null}
      {worry ? (
        <>
          <path d="M15 27 L23 30" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
          <path d="M49 26.5 L41 30" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
        </>
      ) : null}
      {smile ? (
        <>
          <ellipse cx="16.5" cy="44" rx="2.4" ry="1.5" fill={EAR} opacity="0.95" />
          <ellipse cx="48" cy="43.5" rx="2.3" ry="1.4" fill={EAR} opacity="0.95" />
        </>
      ) : null}
      <ellipse cx="32.4" cy="44.2" rx="2.3" ry="1.6" fill={NOSE} />
      <path d={mouthPath(face)} fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      {face === "excited" ? (
        <path d="M50 18 l1.2 2.4 2.4 1.2 -2.4 1.2 -1.2 2.4 -1.2 -2.4 -2.4 -1.2 2.4 -1.2 Z" fill="#fff4b8" />
      ) : null}
      {face === "sleep" ? (
        <g className="cat-zzz" fill={INK} fontFamily="ui-sans-serif, sans-serif" fontWeight="700">
          <text x="47" y="18" fontSize="7">
            z
          </text>
          <text x="53" y="12" fontSize="9">
            z
          </text>
        </g>
      ) : null}
    </svg>
  );
}

function Eye({
  cx,
  cy,
  r,
  open,
  pupil,
  lookX,
  lookY,
}: {
  cx: number;
  cy: number;
  r: number;
  open: number;
  pupil: number;
  lookX: number;
  lookY: number;
}) {
  if (open < 0.15) return null;
  return (
    <g style={{ transform: `translate(${cx}px, ${cy}px) scale(1, ${open})` }}>
      <circle r={r} fill={EYE} stroke={INK} strokeWidth="1.7" />
      <circle className="cat-pupil" r={pupil} fill="#2c241c" style={{ transform: `translate(${lookX}px, ${lookY}px)` }} />
      <circle r="1.15" fill="#fff" style={{ transform: `translate(${lookX - r * 0.32}px, ${lookY - r * 0.35}px)` }} />
    </g>
  );
}

function mouthPath(mood: CatMood): string {
  if (mood === "smile" || mood === "excited") return "M25 48 Q33 55.5 41.5 47.6";
  if (mood === "worry") return "M26 51.2 Q32.6 48.2 39.2 51.2";
  if (mood === "startle") return "M30 49.2 Q32.6 52 35.2 49.2";
  if (mood === "sleep" || mood === "drowsy") return "M28 49.6 Q32.6 52 37 49.6";
  return "M26.5 49.2 Q32.6 52.8 39 48.8";
}

export function MarkX({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("h-[42%] w-[42%]", className)}>
      <path d="M18 18 L46 46 M46 18 L18 46" fill="none" stroke="#3d302c" strokeWidth="12" strokeLinecap="round" />
      <path d="M18 18 L46 46 M46 18 L18 46" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

export function ConflictMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("pointer-events-none absolute inset-[6%]", className)}>
      <circle cx="32" cy="32" r="24" fill="rgb(255 255 255 / 0.2)" stroke="#e23b4a" strokeWidth="5" />
      <path d="M16 48 L48 16" fill="none" stroke="#e23b4a" strokeWidth="5" strokeLinecap="round" />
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
