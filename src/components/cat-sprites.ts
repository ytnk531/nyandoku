import { accessorySrc } from "../game/accessories.ts";
import { knownAvatar } from "../game/avatars.ts";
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

export function catSprite(name: CatSpriteName, avatar = "hachiware"): { src: string; srcSet: string } {
  const id = knownAvatar(avatar);
  const file = (width: number) => (id === "hachiware" ? `/cats/cat-${name}-${width}.webp` : `/cats/${id}/cat-${name}-${width}.webp`);
  return {
    src: file(128),
    srcSet: WIDTHS.map((width) => `${file(width)} ${width}w`).join(", "),
  };
}

/** Decode the selected cat only, so the face never flashes empty. */
export function preloadCatSprites(avatar = "hachiware"): void {
  if (typeof window === "undefined") return;
  for (const name of CAT_SPRITES) {
    for (const width of WIDTHS) {
      const image = new Image();
      image.decoding = "async";
      image.src = spriteFile(avatar, name, width);
      void image.decode?.().catch(() => undefined);
    }
  }
}

export function preloadAccessories(ids: readonly string[]): void {
  if (typeof window === "undefined") return;
  for (const id of ids) {
    const image = new Image();
    image.decoding = "async";
    image.src = accessorySrc(id);
    void image.decode?.().catch(() => undefined);
  }
}

function spriteFile(avatar: string, name: CatSpriteName, width: number): string {
  const id = knownAvatar(avatar);
  return id === "hachiware" ? `/cats/cat-${name}-${width}.webp` : `/cats/${id}/cat-${name}-${width}.webp`;
}
