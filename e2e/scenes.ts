import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import type { Puzzle } from "../src/game/types.ts";
import { CHAPTERS } from "../src/game/chapters.ts";
import { dailyPuzzle, pickSource } from "../src/game/daily.ts";
import { randomPuzzle, type RandomPool } from "../src/game/random-pool.ts";
import { finishCelebration, hashOf, LADDER, placeSolution, saveWith, touchTap } from "./helpers.ts";
import { QUIET_SEEN_ID, type Skip } from "./seen.ts";
import { kindOf } from "../scripts/affected.ts";

/**
 * Every screen and dialog of the game, each opened from a fresh page. Shared by the layout
 * sweep (overlap at every size) and the accessibility sweep (axe). A new screen or dialog only
 * needs a line here, and `covers` names it: tests/scenes.test.ts fails while a route in
 * src/nav.ts or a dialog in src/components (a file that uses ui/sheet) has no scene.
 */
const PUZZLES = (["normal", "hard", "ultra", "extra", "extra-2", "extra-3"] as const).flatMap(
  (pack) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${pack}.json`, import.meta.url), "utf8")) as Puzzle[],
);
const byId = (id: string) => PUZZLES.find((puzzle) => puzzle.id === id)!;
const LADDER_CHAPTERS = JSON.parse(readFileSync(new URL("../src/data/ladder.json", import.meta.url), "utf8")) as { id: string; chapter: string }[];
const first = byId(LADDER[0]!);
const largest = LADDER.map(byId).reduce((big, puzzle) => (puzzle.size > big.size ? puzzle : big));
const EVERYTHING_OPEN = saveWith(LADDER);
const RANDOM_POOL = JSON.parse(readFileSync(new URL("../src/data/random-pool.json", import.meta.url), "utf8")) as RandomPool;

export type Scene = {
  name: string;
  open: (page: Page) => Promise<void>;
  /** Routes ("route:home") and dialog components ("RuleGuide") this scene shows. */
  covers?: string[];
  /** Which first-run dialogs count as already seen; all of them unless set. */
  skip?: Skip;
};

export const EVERY_SCENE: Scene[] = [
  { name: "ホーム", covers: ["route:home"], open: (page) => visit(page, "/#/") },
  {
    // The longest home texts: a board in progress and a streak still open today.
    name: "ホーム つづきと連続日数",
    open: async (page) => {
      const daily: Record<string, { source: string; clearedAt: string }> = {};
      for (let back = 1; back <= 12; back += 1) {
        const date = new Date(Date.now() - back * 86_400_000);
        const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
        daily[key] = { source: first.id, clearedAt: date.toISOString() };
      }
      await visitPlay(page, `/#/play/${first.id}`, saveWith([], { daily }));
      const free = Array.from({ length: first.size }, (_, row) => row).filter((row) => !first.givens.includes(row * first.size + first.solution[row]!));
      for (const row of free.slice(0, 2)) await touchTap(page, `cell-${row}-${first.solution[row]}`, 2);
      await page.getByTestId("back").click();
      await page.goto("/#/");
      await expect(page.getByTestId("daily-note")).toContainText("連続12日");
      await expect(page.getByTestId("continue")).toContainText("つづきから");
    },
  },
  {
    name: "ホーム 保存できないブラウザ",
    skip: { notes: false },
    open: async (page) => {
      await page.addInitScript(() => {
        Object.defineProperty(window, "localStorage", {
          configurable: true,
          get() {
            throw new DOMException("The operation is insecure.", "SecurityError");
          },
        });
      });
      await page.goto("/#/");
      await page.getByRole("button", { name: "スキップ" }).click();
      await expect(page.getByTestId("save-trouble")).toBeVisible();
    },
  },
  ...CHAPTERS.map((chapter) => ({ name: `レベル一覧 ${chapter}`, covers: ["route:levels"], open: (page: Page) => visit(page, `/#/levels/${chapter}`, EVERYTHING_OPEN) })),
  {
    name: "レベル一覧 評価つき",
    open: async (page) => {
      const rated = (rating: string) => ({ rating, reasons: [], text: "", at: "2026-12-06T00:00:00.000Z", sentAt: "2026-12-06T00:00:00.000Z" });
      const ratings = { [hashOf(LADDER[0]!)]: rated("good"), [hashOf(LADDER[1]!)]: rated("ok"), [hashOf(LADDER[2]!)]: rated("bad") };
      await visit(page, "/#/levels/intro", saveWith(LADDER.slice(0, 3), { ratings }));
      await expect(page.getByTestId(`rating-mark-${LADDER[0]!}`)).toBeVisible();
    },
  },
  {
    // A fresh player taps a level that is still locked.
    name: "レベル一覧 ロックの案内",
    open: async (page) => {
      await visit(page, "/#/levels/attack");
      await page.locator("[data-locked='true']").first().click();
      await expect(page.getByTestId("lock-message")).toBeVisible();
    },
  },
  {
    name: "レベル一覧 評価を直す",
    open: async (page) => {
      const ratings = { [hashOf(LADDER[0]!)]: { rating: "bad", reasons: [], text: "", at: "2026-12-06T00:00:00.000Z", sentAt: "2026-12-06T00:00:00.000Z" } };
      await visit(page, "/#/levels/intro", saveWith(LADDER.slice(0, 1), { ratings }));
      await page.getByTestId(`rating-mark-${LADDER[0]!}`).click();
      await page.waitForTimeout(300);
    },
  },
  { name: "手筋集", covers: ["route:techniques"], open: (page) => visit(page, "/#/techniques") },
  {
    name: "ランキング 参加前",
    covers: ["route:ranking"],
    open: async (page) => {
      await visit(page, "/#/ranking");
      await expect(page.getByTestId("ranking-empty")).toBeVisible();
    },
  },
  {
    // The longest names and points, the player's own row highlighted, and the leave link.
    name: "ランキング 参加中",
    open: async (page) => {
      await page.addInitScript((entries) => {
        if (!localStorage.getItem("nyandoku-fake-ranking")) localStorage.setItem("nyandoku-fake-ranking", entries);
      }, rankingEntries(20));
      await visit(page, "/#/ranking", saveWith(LADDER.slice(0, 12)));
      await page.getByTestId("ranking-join").click();
      await expect(page.getByTestId("ranking-me")).toContainText("位");
    },
  },
  {
    // An honored player's one-time gift (src/ranking/honors.ts), and their badge on the ranking.
    name: "贈り物のお知らせ",
    covers: ["GiftNotice"],
    open: async (page) => {
      await page.addInitScript((entries) => {
        if (sessionStorage.getItem("gift-seeded")) return;
        localStorage.setItem("nyandoku-fake-ranking", entries);
        localStorage.setItem("nyandoku-fake-ranking-anon", "fake-honoree");
        localStorage.setItem("nyandoku-ranking-v1", JSON.stringify({ sent: "" }));
        sessionStorage.setItem("gift-seeded", "1");
      }, JSON.stringify({ "fake-honoree": { cat: "hachiware", tag: 401, points: 11_000, clears: 145, at: 0 } }));
      await visit(page, "/#/");
      await expect(page.getByTestId("gift-notice")).toBeVisible();
    },
  },
  {
    name: "ランキング 表彰のしるし",
    open: async (page) => {
      await page.addInitScript((entries) => {
        if (!localStorage.getItem("nyandoku-fake-ranking")) localStorage.setItem("nyandoku-fake-ranking", entries);
      }, JSON.stringify({ ...JSON.parse(rankingEntries(5)), "fake-honoree": { cat: "blue", tag: 999, points: 11_999, clears: 145, at: 0 } }));
      await visit(page, "/#/ranking");
      await expect(page.getByTestId("ranking-badge")).toBeVisible();
    },
  },
  { name: "今日の1問", covers: ["route:daily"], open: (page) => visitPlay(page, "/#/daily", saveWith(LADDER.slice(0, 5))) },
  {
    name: "今日の1問 クリア",
    open: async (page) => {
      // A fresh player: today's source is then picked from the first levels, as daily.spec.ts does.
      await visitPlay(page, "/#/daily");
      const day = await page.evaluate(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      });
      const daily = dailyPuzzle(day, byId(pickSource(day, LADDER.slice(0, 5))!));
      await placeSolution(page, daily);
      await finishCelebration(page);
      await expect(page.getByTestId("daily-streak")).toBeVisible();
    },
  },
  {
    name: "ランダム 出した問題の一覧",
    covers: ["route:random"],
    open: async (page) => {
      const d = new Date();
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const random: Record<string, { day: string; at: string; clearedAt?: string }> = {};
      for (let i = 0; i < 4; i += 1) random[`random-pair-${i}-1-${i}`] = { day, at: `2026-01-01T00:00:0${i}.000Z`, ...(i % 2 ? { clearedAt: "2026-01-01T01:00:00.000Z" } : {}) };
      random["random-pair-9-2-9"] = { day: "2026-01-01", at: "2025-12-31T00:00:00.000Z" };
      await visit(page, "/#/random", saveWith(LADDER.slice(0, 60), { random }));
      await expect(page.getByTestId("random-board")).toHaveCount(5);
    },
  },
  {
    name: "ランダム 1問",
    covers: ["route:randomPlay"],
    open: async (page) => {
      const d = new Date();
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      await visitPlay(page, "/#/random/random-pair-0-3-7", saveWith(LADDER.slice(0, 60), { random: { "random-pair-0-3-7": { day, at: new Date().toISOString() } } }));
    },
  },
  {
    name: "ランダム クリア",
    open: async (page) => {
      const d = new Date();
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      await visitPlay(page, "/#/random/random-pair-0-3-7", saveWith(LADDER.slice(0, 60), { random: { "random-pair-0-3-7": { day, at: new Date().toISOString() } } }));
      await placeSolution(page, randomPuzzle({ tier: "pair", board: 0, turn: 3, colors: 7 }, RANDOM_POOL)!);
      await finishCelebration(page);
      await expect(page.getByTestId("random-next")).toBeVisible();
    },
  },
  { name: "プレイ 最初の問題", covers: ["route:play"], open: (page) => visitPlay(page, `/#/play/${first.id}`) },
  { name: `プレイ いちばん大きい盤 ${largest.size}×${largest.size}`, open: (page) => visitPlay(page, `/#/play/${largest.id}`, EVERYTHING_OPEN) },
  { name: "プレイ 色に文字", open: (page) => visitPlay(page, `/#/play/${largest.id}`, saveWith(LADDER, { settings: { regionLetters: true } })) },
  {
    name: "プレイ リセットの確認",
    covers: ["ResetConfirm"],
    open: async (page) => {
      await visitPlay(page, `/#/play/${first.id}`);
      await page.locator("[data-cell='true'][data-state='empty']").first().click();
      await expect(page.locator("[data-cell='true'][data-state='mark']").first()).toBeVisible();
      await page.waitForTimeout(400);
      await page.getByTestId("reset").click();
      await expect(page.getByTestId("reset-confirm")).toBeVisible();
    },
  },
  { name: "設定", covers: ["SettingsDialog"], open: (page) => fromHome(page, "settings") },
  {
    name: "設定 書き出し",
    open: async (page) => {
      await fromHome(page, "settings");
      await page.getByTestId("save-export").click();
      await expect(page.getByTestId("save-code")).toBeVisible();
    },
  },
  {
    name: "設定 読み込み",
    open: async (page) => {
      await fromHome(page, "settings");
      await page.getByTestId("save-import-open").click();
      await expect(page.getByTestId("save-import-text")).toBeVisible();
    },
  },
  {
    name: "設定 読み込んだあと",
    open: async (page) => {
      await fromHome(page, "settings");
      await page.getByTestId("save-import-open").click();
      await page.getByTestId("save-import-text").fill(saveWith(LADDER.slice(0, 2)));
      await page.getByTestId("save-import").click();
      await expect(page.getByTestId("save-import-undo")).toBeVisible();
    },
  },
  {
    name: "設定 引き継ぎ中",
    open: async (page) => {
      await fromHome(page, "settings");
      await page.getByTestId("sync-sign-in").click();
      await expect(page.getByTestId("sync-state")).toContainText("Google で引き継ぎ中です。");
    },
  },
  {
    // Both this device and the cloud have clears: the first sign-in asks before joining them.
    name: "設定 引き継ぎの確認",
    open: async (page) => {
      await page.addInitScript((copy) => localStorage.setItem("nyandoku-fake-cloud", copy), `j1:${saveWith(LADDER.slice(0, 2))}`);
      await visit(page, "/#/", saveWith(LADDER.slice(0, 3)));
      await page.getByTestId("settings").click();
      await page.getByTestId("sync-sign-in").click();
      await expect(page.getByTestId("sync-question")).toBeVisible();
    },
  },
  {
    // Not signed in with Google: about to delete the anonymous server copy.
    name: "設定 サーバーの記録を消す確認",
    open: async (page) => {
      await fromHome(page, "settings");
      await page.getByTestId("sync-delete").click();
      await expect(page.getByTestId("sync-delete-confirm")).toBeVisible();
    },
  },
  {
    name: "設定 サーバーへの保存を止めた",
    open: async (page) => {
      await page.addInitScript(() => localStorage.setItem("nyandoku-server-copy-off", "2026-12-17T00:00:00.000Z"));
      await fromHome(page, "settings");
      await expect(page.getByTestId("server-copy-resume")).toBeVisible();
    },
  },
  {
    name: "設定 Safari",
    open: async (page) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
      });
      await fromHome(page, "settings");
      await expect(page.getByTestId("save-risk")).toBeVisible();
    },
  },
  { name: "遊び方", covers: ["RuleGuide"], open: (page) => fromHome(page, "rules") },
  { name: "ねこ部屋", covers: ["CatRoom"], open: (page) => fromHome(page, "cat-room-open") },
  {
    name: "ねこ部屋 買う確認",
    open: async (page) => {
      await fromHome(page, "cat-room-open");
      await page.locator("[data-testid^='avatar-']").nth(1).click();
      await expect(page.getByTestId("avatar-confirm")).toBeVisible();
    },
  },
  {
    name: "ねこ部屋 小物",
    open: async (page) => {
      await fromHome(page, "cat-room-open");
      await page.getByTestId("tab-style").click();
    },
  },
  {
    // With points to spend: the buy button is live.
    name: "ねこ部屋 小物 買う確認",
    open: async (page) => {
      await visit(page, "/#/", saveWith(LADDER.slice(0, 3), { wallet: { points: 5000, earnedLog: [] } }));
      await page.getByTestId("cat-room-open").click();
      await page.getByTestId("tab-style").click();
      await page.locator("[data-testid^='item-']").nth(1).click();
      await expect(page.getByTestId("avatar-confirm")).toBeVisible();
    },
  },
  {
    // Hat over the ears and collar under the chin reach past the cat: the preview must leave them room.
    name: "ねこ部屋 小物 着けている",
    open: async (page) => {
      const accessories = { owned: ["straw-hat", "collar-blue-heart", "glasses"], equipped: { head: "straw-hat", face: "glasses", neck: "collar-blue-heart" } };
      await visit(page, "/#/", saveWith(LADDER.slice(0, 3), { accessories }));
      await page.getByTestId("cat-room-open").click();
      await page.getByTestId("tab-style").click();
      await expect(page.locator("[data-testid='style-preview'] [data-testid='accessory']")).toHaveCount(3);
    },
  },
  {
    // Nothing read yet: an important note opens by itself, otherwise the newest one from home's line.
    name: "お知らせ", covers: ["WhatsNew"],
    skip: { notes: false },
    open: async (page) => {
      await visit(page, "/#/");
      await expect(page.getByTestId("home-screen")).toBeVisible();
      if (!(await page.getByTestId("notes-close").isVisible())) await page.getByTestId("news").click();
      await expect(page.getByTestId("notes-close")).toBeVisible();
    },
  },
  {
    // Only small notes unread: they wait as one line on home instead of opening.
    name: "ホーム お知らせの1行",
    skip: { notes: false },
    open: async (page) => {
      await page.addInitScript((seen) => (seen ? localStorage.setItem("nyandoku-notes-seen", seen) : undefined), QUIET_SEEN_ID);
      await visit(page, "/#/");
      await expect(QUIET_SEEN_ID ? page.getByTestId("news") : page.getByTestId("notes-close")).toBeVisible();
    },
  },
  {
    name: "クリア",
    open: async (page) => {
      await visit(page, `/#/play/${first.id}`);
      await placeSolution(page, first);
      await finishCelebration(page);
    },
  },
  {
    // A replay faster than the stored best: the longest best line (new record and the old time).
    name: "クリア 自己ベスト更新",
    open: async (page) => {
      const replay = JSON.parse(saveWith([first.id])) as { progress: { cleared: Record<string, { firstClearedAt: string; bestMs?: number }> } };
      for (const entry of Object.values(replay.progress.cleared)) entry.bestMs = 3_600_000;
      await visit(page, `/#/play/${first.id}`, JSON.stringify(replay));
      await placeSolution(page, first);
      await finishCelebration(page);
      await expect(page.getByTestId("clear-best")).toHaveAttribute("data-best", "new");
    },
  },
  {
    // 11 clears, then the 13th level: no goal close by, so the clear screen points to today's puzzle.
    name: "クリア 今日の1問へのおすすめ",
    open: async (page) => {
      // 11 clears, then a level early in the long pair chapter: no unlock or chapter end close by.
      const target = byId(LADDER[18]!);
      await visitPlay(page, `/#/play/${target.id}`, saveWith(LADDER.slice(0, 11)));
      await placeSolution(page, target);
      await finishCelebration(page);
      await expect(page.getByTestId("daily-nudge")).toBeVisible();
    },
  },
  {
    // The rating row at its tallest: reasons and the free text open.
    name: "クリア 評価にひとこと",
    open: async (page) => {
      await visit(page, `/#/play/${first.id}`);
      await placeSolution(page, first);
      await finishCelebration(page);
      await page.getByTestId("rate-bad").click();
      await page.getByTestId("rate-text-toggle").click();
      await expect(page.getByTestId("rate-text")).toBeVisible();
    },
  },
  {
    name: "クリア 章の最後の1面",
    open: async (page) => {
      // The intro's last level as the 10th clear, so the chapter line and the unlock note show together.
      const intro = LADDER_CHAPTERS.filter((entry) => entry.chapter === "intro").map((entry) => entry.id);
      const introLast = intro.at(-1)!;
      const others = [...intro.slice(0, -1), ...LADDER.filter((id) => !intro.includes(id))].slice(0, 9);
      await visit(page, `/#/play/${introLast}`, saveWith(others));
      await placeSolution(page, byId(introLast));
      await finishCelebration(page);
      await expect(page.getByTestId("chapter-goal")).toBeVisible();
      await expect(page.getByTestId("unlocked-note")).toBeVisible();
    },
  },
  {
    name: "クリア 最後の章の最後の1面",
    open: async (page) => {
      const last = LADDER.at(-1)!;
      await visit(page, `/#/play/${last}`, saveWith(LADDER.slice(0, -1)));
      await placeSolution(page, byId(last));
      await finishCelebration(page);
      await expect(page.getByTestId("chapter-goal")).toBeVisible();
    },
  },
  {
    name: "集計のおたずね",
    covers: ["StatsConsent"],
    open: async (page) => {
      // Asked only when the build has a stats site (playwright.config.ts gives the e2e build one),
      // after a few clears, and never in an automated browser: this page plays a person.
      await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
      await visit(page, "/#/", saveWith(LADDER.slice(0, 10)));
      await expect(page.getByTestId("stats-consent")).toBeVisible();
    },
  },
  {
    name: "ヒント 見る所",
    open: async (page) => {
      await visit(page, `/#/play/${largest.id}`, EVERYTHING_OPEN);
      await page.getByTestId("hint").click();
      await expect(page.getByTestId("hint-card")).toHaveAttribute("data-hint-step", "1");
    },
  },
  {
    name: "ヒント 答えのマス",
    open: async (page) => {
      await visit(page, `/#/play/${largest.id}`, EVERYTHING_OPEN);
      await page.getByTestId("hint").click();
      await page.getByTestId("hint").click();
      await expect(page.getByTestId("hint-card")).toHaveAttribute("data-hint-step", "2");
    },
  },
  {
    name: "ゲームオーバー",
    open: async (page) => {
      await visit(page, `/#/play/${first.id}`);
      for (const id of wrongCells(first, 3)) await touchTap(page, id, 2);
      await expect(page.getByTestId("game-over-card")).toBeVisible();
    },
  },
];

const homeless = EVERY_SCENE.filter((scene) => !kindOf(scene.name));
if (homeless.length > 0) throw new Error(`scripts/affected.ts の ON_SCREEN に、この場面に出る部品を書いてください: ${homeless.map((scene) => scene.name).join("、")}`);
/** Only the kinds of scene a change can touch, when the run was told (scripts/affected.ts); all of them otherwise. */
const kinds = process.env.E2E_SCENES?.split("\n").filter(Boolean) ?? [];
const wanted = kinds.length === 0 ? EVERY_SCENE : EVERY_SCENE.filter((scene) => kinds.includes(kindOf(scene.name)!));
/** CI deals the scenes out to its machines: "0,3/12" is the 1st and 4th of every 12. */
const [mine, slices] = (process.env.E2E_SLICES || "0/1").split("/").map((part) => part.split(",").map(Number)) as [number[], number[]];
export const SCENES = wanted.filter((_, index) => mine.includes(index % slices[0]!));

/** Fake ranking entries (src/sync/fake.ts) with the longest cat name and big scores. */
function rankingEntries(count: number): string {
  const cats = ["blue", "sabatora", "siamese", "kuro", "mike", "chatora", "hachiware"];
  const entries = Object.fromEntries(
    Array.from({ length: count }, (_, index) => [`player-${index}`, { cat: cats[index % cats.length], tag: 999 - index, points: 11_000 - index * 397, clears: 145 - index, at: 0 }]),
  );
  return JSON.stringify(entries);
}

/** A play screen: its code is a chunk of its own, so wait until the board is up. */
async function visitPlay(page: Page, url: string, save?: string) {
  await visit(page, url, save);
  await expect(page.getByTestId("board")).toBeVisible();
}

async function visit(page: Page, url: string, save?: string) {
  if (save) await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), save);
  await page.goto(url);
}

async function fromHome(page: Page, button: string) {
  await visit(page, "/#/");
  await page.getByTestId(button).click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  // The dialog or room opens over home.
  await page.waitForTimeout(300);
}

function wrongCells(board: Puzzle, count: number): string[] {
  const ids: string[] = [];
  for (let index = 0; index < board.regions.length && ids.length < count; index += 1) {
    const row = Math.floor(index / board.size);
    const col = index % board.size;
    if (board.givens.includes(index) || board.solution[row] === col) continue;
    ids.push(`cell-${row}-${col}`);
  }
  return ids;
}
