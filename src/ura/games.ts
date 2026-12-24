import type { Game, Group } from "./base.ts";
import { LINE_GAMES } from "./lines.ts";
import { NUMBER_GAMES } from "./numbers.ts";
import { PAINT_GAMES } from "./paint.ts";
import { PLACE_GAMES } from "./place.ts";

export const GAMES: Game[] = [...NUMBER_GAMES, ...PLACE_GAMES, ...PAINT_GAMES, ...LINE_GAMES];
export const GROUPS: { id: Group; name: string }[] = [
  { id: "place", name: "さがして置く" },
  { id: "number", name: "数字をうめる" },
  { id: "paint", name: "ぬりわける" },
  { id: "line", name: "線をひく" },
];
export const gameById = (id: string | undefined): Game | undefined => GAMES.find((game) => game.id === id);
/** Each pack holds LEVELS × PER_LEVEL boards, easiest level first. */
export const LEVELS = ["やさしい", "ふつう", "むずかしい"] as const;
export const PER_LEVEL = 10;
