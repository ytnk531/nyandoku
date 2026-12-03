import type { CatMood } from "../game/cat-mood.ts";

export const CAT_SPRITES = ["normal", "smile", "sleep", "worried", "blink", "surprised"] as const;

export type CatSpriteName = (typeof CAT_SPRITES)[number];

const WIDTHS = [64, 128] as const;

export function spriteForMood(mood: CatMood): CatSpriteName {
  if (mood === "smile" || mood === "excited") return "smile";
  if (mood === "sleep") return "sleep";
  if (mood === "worry") return "worried";
  if (mood === "blink" || mood === "drowsy") return "blink";
  if (mood === "startle") return "surprised";
  return "normal";
}

export function catSprite(name: CatSpriteName): { src: string; srcSet: string } {
  return {
    src: `/cats/cat-${name}-128.webp`,
    srcSet: WIDTHS.map((width) => `/cats/cat-${name}-${width}.webp ${width}w`).join(", "),
  };
}

/** Decode every expression before a swap, so the face never flashes empty. */
export function preloadCatSprites(): void {
  if (typeof window === "undefined") return;
  for (const name of CAT_SPRITES) {
    for (const width of WIDTHS) {
      const image = new Image();
      image.decoding = "async";
      image.src = `/cats/cat-${name}-${width}.webp`;
      void image.decode?.().catch(() => undefined);
    }
  }
}
