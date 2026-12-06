/**
 * Screenshots of home, the level list and the play screen (small, middle and 11×11 boards) at phone / tablet / desktop sizes,
 * so a change can be looked at the way players see it. Writes to .visual-check/ (gitignored).
 *
 *   npm run build && npm run visual-check                       # serves dist/ itself
 *   npm run visual-check -- --url http://127.0.0.1:4317  # an already running server
 *
 * The browser comes from e2e/chrome.ts: CHROME_PATH, else Playwright's Chromium, else
 * /usr/bin/google-chrome (cloud sessions can't download Playwright's own Chromium).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { chromium } from "playwright";
import { chromePath } from "../e2e/chrome.ts";

const VIEWPORTS = [
  { name: "phone-s", width: 360, height: 640 },
  { name: "phone", width: 412, height: 915 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 },
  { name: "desktop-l", width: 1920, height: 1080 },
];
/** Open on a new save: 6×6, 8×8 and 11×11 boards from the first ten levels. */
const PLAY = ["normal-1", "hard-1", "hard-5"] as const;
const OUT = ".visual-check";

const urlFlag = process.argv.indexOf("--url");
let server: ChildProcess | null = null;
let base = urlFlag > 0 ? process.argv[urlFlag + 1]! : "http://127.0.0.1:4320";
if (urlFlag < 0) {
  if (!existsSync("dist/index.html")) throw new Error("dist/ がありません。先に npm run build してください。");
  server = spawn("node_modules/.bin/vite", ["preview", "--host", "127.0.0.1", "--port", "4320", "--strictPort", "--bypass-lock"], { stdio: ["ignore", "ignore", "inherit"] });
  base = "http://127.0.0.1:4320";
  for (let tries = 0; ; tries += 1) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      if (server.exitCode !== null) throw new Error("vite preview exited (another preview running? see its error above)");
      if (tries > 150) throw new Error("preview server did not start");
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

const browser = await chromium.launch({ executablePath: chromePath() });
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
try {
  for (const viewport of VIEWPORTS) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    await page.addInitScript(() => {
      localStorage.setItem("nyandoku-rules-seen", "1");
      localStorage.setItem("nyandoku-notes-seen", "2026-12-06-color-shapes");
      localStorage.setItem("nyandoku-techniques-seen", JSON.stringify(["lock", "attack", "count-2", "count-n"]));
    });
    const shoot = async (name: string) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);
      const file = `${OUT}/${viewport.name}-${viewport.width}x${viewport.height}-${name}.png`;
      await page.screenshot({ path: file });
      console.log(file);
    };
    await page.goto(`${base}/#/`);
    await page.getByTestId("home-screen").waitFor();
    await shoot("home");
    await page.goto(`${base}/#/levels/intro`);
    await page.getByTestId("levels-screen").waitFor();
    await shoot("levels");
    await page.goto(`${base}/#/techniques`);
    await page.getByTestId("techniques-screen").waitFor();
    await shoot("techniques");
    for (const id of PLAY) {
      await page.goto(`${base}/#/play/${id}`);
      await page.getByTestId("board").waitFor();
      await shoot(id);
    }
    await page.close();
  }
} finally {
  await browser.close();
  server?.kill();
}
