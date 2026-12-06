import { mkdirSync } from "node:fs";
import { test } from "./fixture.ts";
import { SCENES } from "./scenes.ts";
import { skipIntros } from "./seen.ts";

/** Run through playwright.visual.config.ts (`npm run visual-check`), not the e2e suite. */
const VIEWPORTS = [
  { name: "phone-s", width: 360, height: 640 },
  { name: "phone", width: 412, height: 915 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 },
  { name: "desktop-l", width: 1920, height: 1080 },
  // A phone on its side: the clear screen moves its buttons to a dock on the right.
  { name: "phone-land", width: 844, height: 390 },
];
const OUT = ".visual-check";
mkdirSync(OUT, { recursive: true });

for (const scene of SCENES) {
  test(scene.name, async ({ page }) => {
    await page.setViewportSize(VIEWPORTS[0]!);
    await skipIntros(page, scene.skip);
    await scene.open(page);
    await page.evaluate(() => document.fonts.ready);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(400);
      const file = `${OUT}/${viewport.name}-${viewport.width}x${viewport.height}-${scene.name.replace(/[\s/×]+/g, "_")}.png`;
      await page.screenshot({ path: file });
      console.log(file);
    }
  });
}
