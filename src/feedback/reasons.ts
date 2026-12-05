import type { RatingValue } from "../storage.ts";

export const REASONS: Record<RatingValue, { id: string; label: string }[]> = {
  good: [
    { id: "right", label: "ちょうどいい難しさ" },
    { id: "spark", label: "ひらめきがあった" },
    { id: "fun", label: "解くのが気持ちいい" },
  ],
  ok: [
    { id: "harder", label: "もう少し難しくていい" },
    { id: "easier", label: "もう少し簡単でいい" },
    { id: "flat", label: "印象に残らない" },
  ],
  bad: [
    { id: "easy", label: "簡単すぎ" },
    { id: "hard", label: "難しすぎ" },
    { id: "guess", label: "当てずっぽうが必要" },
    { id: "chore", label: "作業っぽい" },
  ],
};
