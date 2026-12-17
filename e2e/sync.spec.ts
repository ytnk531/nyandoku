import type { Page } from "@playwright/test";
import { expect, test } from "./fixture.ts";
import { LADDER, saveWith } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

// e2e builds keep the cloud in localStorage (src/sync/fake.ts), so a second page stands in for
// a second device by being handed that value.
const CLOUD = "nyandoku-fake-cloud";
const clears = (page: Page) => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("nyandoku-save-v3") ?? "{}").progress?.cleared ?? {}).length);

async function openDevice(page: Page, save: string, cloud: string | null = null) {
  await skipIntros(page);
  await page.addInitScript(
    ([payload, copy, key]) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem("nyandoku-save-v3", payload!);
      if (copy) localStorage.setItem(key!, copy);
      sessionStorage.setItem("seeded", "1");
    },
    [save, cloud, CLOUD],
  );
  await page.goto("/");
  await page.getByTestId("settings").click();
}

test("Google でログインすると、別の端末のクリアとまとめて引き継げる", async ({ page, browser }) => {
  // The phone: levels 1 to 4.
  await openDevice(page, saveWith(LADDER.slice(0, 4)));
  await page.getByTestId("sync-sign-in").click();
  await expect(page.getByTestId("sync-message")).toHaveText(/引き継ぎを始めました/);
  await expect(page.getByTestId("sync-state")).toContainText("Google で引き継ぎ中です。");
  const cloud = await page.evaluate((key) => localStorage.getItem(key), CLOUD);
  expect(cloud).toMatch(/^g1:/);

  // The PC: levels 3 to 7, then the same Google account.
  const pc = await browser.newPage();
  await openDevice(pc, saveWith(LADDER.slice(2, 7)), cloud);
  await pc.getByTestId("sync-sign-in").click();
  await expect(pc.getByTestId("sync-question")).toContainText("この端末: 5問クリア");
  await expect(pc.getByTestId("sync-question")).toContainText("クラウド: 4問クリア");
  await pc.getByTestId("sync-merge").click();
  await expect(pc.getByTestId("sync-state")).toContainText("Google で引き継ぎ中です。");
  expect(await clears(pc)).toBe(7);

  // Back on the phone, the next sync brings the PC's clears.
  const joined = await pc.evaluate((key) => localStorage.getItem(key), CLOUD);
  await page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [CLOUD, joined]);
  await page.getByTestId("sync-now").click();
  await expect.poll(() => clears(page)).toBe(7);
  await pc.close();
});

test("ログインを途中でやめても、この端末のセーブはそのまま", async ({ page }) => {
  await openDevice(page, saveWith(LADDER.slice(0, 3)));
  await page.evaluate(() => localStorage.setItem("nyandoku-fake-cloud-cancel", "1"));
  await page.getByTestId("sync-sign-in").click();
  await expect(page.getByTestId("sync-message")).toHaveText("ログインをやめました。");
  await expect(page.getByTestId("sync-sign-in")).toBeVisible();
  expect(await clears(page)).toBe(3);
});

test("クラウドのほうを選んでも、この端末のセーブは控えに残る", async ({ page, browser }) => {
  const other = await browser.newPage();
  await openDevice(other, saveWith(LADDER.slice(0, 2)));
  await other.getByTestId("sync-sign-in").click();
  await expect(other.getByTestId("sync-state")).toContainText("Google で引き継ぎ中です。");
  const cloud = await other.evaluate((key) => localStorage.getItem(key), CLOUD);
  await other.close();

  await openDevice(page, saveWith(LADDER.slice(0, 6)), cloud);
  await page.getByTestId("sync-sign-in").click();
  await page.getByTestId("sync-use-cloud").click();
  await expect(page.getByTestId("sync-state")).toContainText("Google で引き継ぎ中です。");
  expect(await clears(page)).toBe(2);
  // This device's own save waits among the import backups (settings 「読み込む前のデータに戻す」).
  const kept = await page.evaluate(() => {
    const backups = JSON.parse(localStorage.getItem("nyandoku-save-v3-before-import") ?? "[]") as string[];
    return backups.map((raw) => Object.keys(JSON.parse(raw).progress.cleared).length);
  });
  expect(kept).toContain(6);
});

test("ログアウトとクラウドのデータの削除では、この端末のセーブは消えない", async ({ page }) => {
  await openDevice(page, saveWith(LADDER.slice(0, 3)));
  await page.getByTestId("sync-sign-in").click();
  await expect(page.getByTestId("sync-state")).toBeVisible();
  await page.getByTestId("sync-delete").click();
  await page.getByTestId("sync-delete-confirm").click();
  await expect(page.getByTestId("sync-message")).toHaveText(/クラウドのデータを消しました/);
  expect(await page.evaluate((key) => localStorage.getItem(key), CLOUD)).toBeNull();
  expect(await clears(page)).toBe(3);
});

// Every player's progress also goes to the server (docs/server-data.md), under an anonymous
// account when they have not signed in with Google.
const ANON_CLOUD = "nyandoku-fake-cloud-anon";
const anonCopy = (page: Page) => page.evaluate((key) => localStorage.getItem(key), ANON_CLOUD);

test("ログインしていなくても、進み具合はサーバーにも保存される", async ({ page }) => {
  await openDevice(page, saveWith(LADDER.slice(0, 3)));
  await expect(page.getByTestId("server-copy-state")).toContainText("サーバーにも保存しています");
  await expect.poll(() => anonCopy(page), { timeout: 15_000 }).toMatch(/^g1:/);
  await expect(page.getByTestId("server-copy-state")).toContainText("保存しました");
});

test("まだ何も遊んでいない端末は、サーバーにアカウントを作らない", async ({ page }) => {
  await openDevice(page, saveWith([]));
  await page.waitForTimeout(6_000);
  expect(await anonCopy(page)).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("nyandoku-fake-ranking-anon"))).toBeNull();
});

test("サーバーに保存していた端末で Google にログインすると、聞かずにそのまま引き継ぐ", async ({ page }) => {
  await openDevice(page, saveWith(LADDER.slice(0, 3)));
  await expect.poll(() => anonCopy(page), { timeout: 15_000 }).toMatch(/^g1:/);
  await page.getByTestId("sync-sign-in").click();
  await expect(page.getByTestId("sync-message")).toHaveText(/引き継ぎを始めました/);
  await expect(page.getByTestId("sync-question")).toHaveCount(0);
  expect(await anonCopy(page)).toBeNull();
  expect(await page.evaluate((key) => localStorage.getItem(key), CLOUD)).toMatch(/^g1:/);
  expect(await clears(page)).toBe(3);
});

test("サーバーの記録を消すと、また保存するまで送らない", async ({ page }) => {
  await openDevice(page, saveWith(LADDER.slice(0, 3)));
  await expect.poll(() => anonCopy(page), { timeout: 15_000 }).toMatch(/^g1:/);
  await page.getByTestId("sync-delete").click();
  await page.getByTestId("sync-delete-confirm").click();
  await expect(page.getByTestId("sync-message")).toHaveText(/消しました/);
  expect(await anonCopy(page)).toBeNull();
  await expect(page.getByTestId("server-copy-state")).toHaveText("サーバーへの保存は止めています。");

  // A reload and a while later, still nothing goes to the server.
  await page.reload();
  await page.getByTestId("settings").click();
  await page.waitForTimeout(6_000);
  expect(await anonCopy(page)).toBeNull();
  expect(await clears(page)).toBe(3);

  await page.getByTestId("server-copy-resume").click();
  await expect.poll(() => anonCopy(page)).toMatch(/^g1:/);
});
