import { expect, test } from "./fixture.ts";
import { layoutProblems } from "./layout-probe.ts";
import { SCENES } from "./scenes.ts";
import { skipIntros } from "./seen.ts";

/**
 * Every screen and dialog, at phone to desktop sizes, through the generic layout probe:
 * no text runs into other text or a button, no buttons sit on each other, nothing is cut off at
 * the sides. Each scene opens once and the same page is resized through the sizes. layout.spec.ts checks the play screen's order part by part; this one needs no list
 * of parts, so a new screen or dialog only needs a line in SCENES (e2e/scenes.ts).
 */
const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 412, height: 915 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
];

for (const scene of SCENES) {
  test(`重なり・はみ出しが無い ${scene.name}`, async ({ page }, testInfo) => {
    // Open the scene once at the narrowest size, then widen the same page step by step.
    await page.setViewportSize(VIEWPORTS[0]!);
    await skipIntros(page, { notes: !scene.keepNotes });
    await scene.open(page);
    await page.evaluate(() => document.fonts.ready);
    const found: string[] = [];
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      // Let entrance transitions and resize-driven layout settle.
      await page.waitForTimeout(250);
      const problems = await layoutProblems(page);
      if (problems.length === 0) continue;
      found.push(...problems.map((problem) => `${viewport.width}×${viewport.height}: ${problem}`));
      await testInfo.attach(`${viewport.width}x${viewport.height}`, { body: await page.screenshot(), contentType: "image/png" });
    }
    expect(found, found.join("\n")).toEqual([]);
  });
}

