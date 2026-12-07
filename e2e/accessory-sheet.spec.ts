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
  // Twice the size, one baseline per cat: a moved collar is a big share of one cat's image, where it was lost in
  // the 1% slack of a single sheet for all seven. These images are also what a reviewer looks at
  // (docs/accessory-review.md; tests/accessory-review.test.ts wants a row for each baseline).
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  await page.goto("http://127.0.0.1:4319/#/debug/accessories");
  await expect(page.getByTestId("accessory-sheet")).toBeVisible();
  await expect(page.getByTestId("accessory-cell")).toHaveCount(7 * 6 * 11);
  await page.evaluate(() => document.fonts.ready);
  for (const section of await page.locator("section[data-cat]").all()) {
    const cat = await section.getAttribute("data-cat");
    await section.screenshot({ path: artifactShot(`accessories-${cat}.png`), scale: "device" });
    await expect(section, `${cat}`).toHaveScreenshot(`accessory-${cat}.png`, { scale: "device", maxDiffPixelRatio: 0.002 });
  }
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
