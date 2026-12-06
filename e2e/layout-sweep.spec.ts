import { expect, test } from "./fixture.ts";
import { driftBetween, horizontalPlaces } from "./layout-drift.ts";
import { layoutProblems } from "./layout-probe.ts";
import { SCENES } from "./scenes.ts";
import { skipIntros } from "./seen.ts";

/**
 * Every screen and dialog, at phone to desktop sizes, through the generic layout probe:
 * no text runs into other text or a button, no buttons sit on each other, nothing is cut off at
 * the sides, and past the phone breakpoint nothing slides out of the centered column as the
 * window widens (e2e/layout-drift.ts). Each scene opens once and the same page is resized through the sizes. layout.spec.ts checks the play screen's order part by part; this one needs no list
 * of parts, so a new screen or dialog only needs a line in SCENES (e2e/scenes.ts).
 */
const VIEWPORTS = [
  { width: 280, height: 500 },
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 412, height: 915 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
  { width: 844, height: 390 },
];

/** The phone size checked again with the browser's text size at 150%. */
const BIG_TEXT_VIEWPORT = { width: 390, height: 844 };

/** Widths past the phone breakpoint (sm, 640px), where the game is one centered column. */
const DRIFT_WIDTHS = [768, 1280, 1920];

for (const scene of SCENES) {
  test(`重なり・はみ出しが無い ${scene.name}`, async ({ page }, testInfo) => {
    // Open the scene once at the narrowest size, then widen the same page step by step.
    await page.setViewportSize(VIEWPORTS[0]!);
    await skipIntros(page, scene.skip);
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
    // A larger text setting (Chrome's font size at 150%): rem-sized parts grow while the screen
    // stays a phone, so a row that only just fits at 16px must still wrap or shrink.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: 24 } });
    await page.setViewportSize(BIG_TEXT_VIEWPORT);
    await page.waitForTimeout(250);
    const bigText = await layoutProblems(page);
    if (bigText.length > 0) {
      found.push(...bigText.map((problem) => `${BIG_TEXT_VIEWPORT.width}×${BIG_TEXT_VIEWPORT.height} 文字150%: ${problem}`));
      await testInfo.attach("big-text", { body: await page.screenshot(), contentType: "image/png" });
    }
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: 16 } });
    // The same window height at each width, so only the width differs (the board sizes itself by height).
    const places = [];
    for (const width of DRIFT_WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(250);
      places.push(await horizontalPlaces(page));
    }
    for (let index = 1; index < places.length; index += 1) {
      const drift = driftBetween(places[index - 1]!, places[index]!, [DRIFT_WIDTHS[index - 1]!, DRIFT_WIDTHS[index]!]);
      if (drift.length === 0) continue;
      found.push(...drift.slice(0, 8).map((line) => `${DRIFT_WIDTHS[index - 1]}→${DRIFT_WIDTHS[index]} 幅: ${line}`));
      await testInfo.attach(`drift-${DRIFT_WIDTHS[index]}`, { body: await page.screenshot(), contentType: "image/png" });
    }
    expect(found, found.join("\n")).toEqual([]);
  });
}

