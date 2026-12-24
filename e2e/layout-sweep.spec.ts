import { expect, test } from "./fixture.ts";
import { driftBetween, horizontalPlaces } from "./layout-drift.ts";
import { layoutProblems } from "./layout-probe.ts";
import { lengthenNumbers } from "./long-values.ts";
import { SCENES } from "./scenes.ts";
import { skipIntros } from "./seen.ts";
import { readFiles, strangersIn } from "../scripts/affected.ts";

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

/**
 * Sizes checked again with a larger browser text size: a phone at 150%, and a desktop window at
 * 200% (WCAG 1.4.4; on a phone 200% would be a 195px-wide screen, past the 320px WCAG reflow asks for).
 */
const BIG_TEXT = [
  { width: 390, height: 844, standard: 24, label: "文字150%" },
  { width: 1280, height: 800, standard: 32, label: "文字200%" },
];

/**
 * Sizes checked again with every number on screen made longer (e2e/long-values.ts): the player's
 * points, clears, streak and rank grow past what a test save holds. The narrow phones, where a
 * longer number has the least room, and a phone on its side.
 */
const LONG_NUMBERS = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 844, height: 390 },
];

/** Widths past the phone breakpoint (sm, 640px), where the game is one centered column. */
const DRIFT_WIDTHS = [768, 1280, 1920];

const files = readFiles();

for (const scene of SCENES) {
  test(`重なり・はみ出しが無い ${scene.name}`, async ({ page }, testInfo) => {
    // Open the scene once at the narrowest size, then widen the same page step by step.
    await page.setViewportSize(VIEWPORTS[0]!);
    await skipIntros(page, scene.skip);
    await scene.open(page);
    await page.evaluate(() => document.fonts.ready);
    const found: string[] = [];
    // Tests are picked by what a scene is said to show (ON_SCREEN in scripts/affected.ts): hold it to that.
    const ids = await page.evaluate(() => [...new Set([...document.querySelectorAll("[data-testid]")].map((element) => element.getAttribute("data-testid")!))]);
    expect(strangersIn(scene.name, ids, files), "scripts/affected.ts の ON_SCREEN に足してください").toEqual([]);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      // Let entrance transitions and resize-driven layout settle.
      await page.waitForTimeout(250);
      const problems = await layoutProblems(page);
      if (problems.length === 0) continue;
      found.push(...problems.map((problem) => `${viewport.width}×${viewport.height}: ${problem}`));
      await testInfo.attach(`${viewport.width}x${viewport.height}`, { body: await page.screenshot(), contentType: "image/png" });
    }
    // A larger text setting (Chrome's font size): rem-sized parts grow while the window stays the
    // same, so a row that only just fits at 16px must still wrap or shrink.
    const cdp = await page.context().newCDPSession(page);
    for (const big of BIG_TEXT) {
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: big.standard } });
      await page.setViewportSize({ width: big.width, height: big.height });
      await page.waitForTimeout(250);
      const bigText = await layoutProblems(page);
      if (bigText.length === 0) continue;
      found.push(...bigText.map((problem) => `${big.width}×${big.height} ${big.label}: ${problem}`));
      await testInfo.attach(`big-text-${big.standard}`, { body: await page.screenshot(), contentType: "image/png" });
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
    // Last, as it rewrites the screen's text: every number two digits longer.
    let lengthened = 0;
    for (const viewport of LONG_NUMBERS) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(250);
      // Again at each size: the app may have re-rendered some text back to its short number.
      lengthened += await lengthenNumbers(page);
      if (lengthened === 0) break;
      const long = await layoutProblems(page);
      if (long.length === 0) continue;
      found.push(...long.map((problem) => `${viewport.width}×${viewport.height} 長い数字: ${problem}`));
      await testInfo.attach(`long-numbers-${viewport.width}x${viewport.height}`, { body: await page.screenshot(), contentType: "image/png" });
    }
    expect(found, found.join("\n")).toEqual([]);
  });
}

