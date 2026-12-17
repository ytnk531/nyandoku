import { CHAPTER_LABEL } from "./game/chapters.ts";
import type { Route } from "./nav.ts";

const APP = "にゃんどく";

/**
 * The tab title for each screen, so browser history, the tab strip and screen readers say
 * where the player is ("レベル 12 | にゃんどく"), not the same name on every screen.
 */
export function screenTitle(route: Route, stepOf: (id: string) => number | undefined): string {
  if (route.name === "home") return APP;
  if (route.name === "techniques") return `手筋集 | ${APP}`;
  if (route.name === "ranking") return `ランキング | ${APP}`;
  if (route.name === "daily") return `今日の1問 | ${APP}`;
  if (route.name === "random") return `ランダム | ${APP}`;
  if (route.name === "randomPlay") return `ランダムの問題 | ${APP}`;
  if (route.name === "levels") return `${CHAPTER_LABEL[route.chapter]}のレベル | ${APP}`;
  const step = stepOf(route.id);
  return step === undefined ? APP : `レベル ${step} | ${APP}`;
}
