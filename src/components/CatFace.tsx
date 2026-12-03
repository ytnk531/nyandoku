import { cn } from "../lib/utils.ts";

type CatFaceProps = {
  sleep?: boolean;
  className?: string;
};

/** Original cat mark. Not taken from the reference game's artwork. */
export function CatFace({ sleep = false, className }: CatFaceProps) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("h-[78%] w-[78%]", className)}>
      <ellipse cx="13" cy="20" rx="8" ry="11" fill="#fffdf8" stroke="#3a2a24" strokeWidth="2.4" />
      <ellipse cx="51" cy="20" rx="8" ry="11" fill="#fffdf8" stroke="#3a2a24" strokeWidth="2.4" />
      <path d="M9 22 Q13 14 17 22" fill="#f4b4c4" />
      <path d="M47 22 Q51 14 55 22" fill="#f4b4c4" />
      <ellipse cx="32" cy="36" rx="20" ry="17" fill="#fffdf8" stroke="#3a2a24" strokeWidth="2.4" />
      <ellipse cx="22" cy="40" rx="3.2" ry="2" fill="#f4b4c4" opacity="0.9" />
      <ellipse cx="42" cy="40" rx="3.2" ry="2" fill="#f4b4c4" opacity="0.9" />
      {sleep ? (
        <>
          <path d="M22 34 q4 4 8 0" fill="none" stroke="#3a2a24" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M34 34 q4 4 8 0" fill="none" stroke="#3a2a24" strokeWidth="2.2" strokeLinecap="round" />
          <text x="48" y="16" fontSize="11" fontWeight="700" fill="#3a2a24">
            z
          </text>
        </>
      ) : (
        <>
          <ellipse cx="25" cy="34" rx="2.2" ry="2.8" fill="#3a2a24" />
          <ellipse cx="39" cy="34" rx="2.2" ry="2.8" fill="#3a2a24" />
        </>
      )}
      <path d="M32 37.5 l-2.1 3.1 h4.2 z" fill="#e07a5f" />
      <path d="M24 45 q8 5 16 0" fill="none" stroke="#3a2a24" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function MarkX({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("h-[42%] w-[42%]", className)}>
      <path
        d="M18 18 L46 46 M46 18 L18 46"
        fill="none"
        stroke="#3d302c"
        strokeWidth="12"
        strokeLinecap="round"
      />
      <path
        d="M18 18 L46 46 M46 18 L18 46"
        fill="none"
        stroke="#fff"
        strokeWidth="6"
        strokeLinecap="round"
      />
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
