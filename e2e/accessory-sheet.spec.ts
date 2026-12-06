import { spawn, type ChildProcess } from "node:child_process";
import { expect, test } from "@playwright/test";
import { artifactShot } from "./shots.ts";

test.describe.configure({ timeout: 180_000 });

let preview: ChildProcess | undefined;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await run(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--outDir", "dist-sheet"], {
    VITE_NYANDOKU_ENV: "staging",
    VITE_UNLOCK_ALL: "1",
  });
  preview = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--outDir", "dist-sheet", "--host", "127.0.0.1", "--port", "4319", "--strictPort", "--bypass-lock"],
    { stdio: "inherit" },
  );
  await waitFor("http://127.0.0.1:4319/");
});

test.afterAll(() => {
  preview?.kill();
});

test("アクセサリーのコンタクトシートが基準と一致する", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 980, height: 800 }, deviceScaleFactor: 1 });
  await page.goto("http://127.0.0.1:4319/#/debug/accessories");
  const sheet = page.getByTestId("accessory-sheet");
  await expect(sheet).toBeVisible();
  await expect(page.getByTestId("accessory-cell")).toHaveCount(7 * 6 * 11);
  await expect(sheet).toHaveScreenshot("accessory-contact.png", { maxDiffPixelRatio: 0.01 });
  await page.screenshot({ path: artifactShot("accessories-sheet-page.png"), fullPage: true });
  await page.close();
});

function run(command: string, args: string[], extra: Record<string, string>): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", env: { ...process.env, ...extra } });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${command} ${args.join(" ")} exited ${code}`))));
  });
}

async function waitFor(url: string) {
  const started = Date.now();
  while (Date.now() - started < 60_000) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // preview is still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`${url} did not start`);
}
