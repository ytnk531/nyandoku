import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, test } from "./fixture.ts";
import { SCENES } from "./scenes.ts";
import { skipIntros } from "./seen.ts";

/**
 * axe-core (WCAG 2.1 A/AA, plus 2.2 AA: taps at least 24px apart, and axe's best practices: one h1, landmarks, heading order) over every screen and dialog: contrast, names on buttons, ARIA that
 * is allowed where it sits, dialogs that have a title. A new screen or dialog in e2e/scenes.ts
 * is checked here too.
 */
const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

type Violation = { id: string; help: string; nodes: { target: string[]; failureSummary?: string }[] };

for (const scene of SCENES) {
  test(`アクセシビリティの違反が無い ${scene.name}`, async ({ page }) => {
    await skipIntros(page, scene.skip);
    await scene.open(page);
    await page.evaluate(() => document.fonts.ready);
    // Entrance animations fade in: jump finite ones to their end so colors are final.
    await page.evaluate(() => {
      for (const animation of document.getAnimations()) {
        const end = animation.effect?.getComputedTiming().endTime;
        if (typeof end === "number" && Number.isFinite(end)) animation.finish();
      }
    });
    // page.evaluate is not subject to the page's CSP, unlike a <script> tag.
    await page.evaluate(AXE_SOURCE);
    const report = await axeReport(page);
    // Again on a phone on its side: sheets then scroll, and the play screen moves its buttons.
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(250);
    report.push(...(await axeReport(page)).map((line) => `844×390: ${line}`));
    expect(report, report.join("\n")).toEqual([]);
  });
}

async function axeReport(page: import("@playwright/test").Page): Promise<string[]> {
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: Violation[] }> } }).axe;
    const result = await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
    return result.violations.map((item) => ({ id: item.id, help: item.help, nodes: item.nodes.slice(0, 3).map((node) => ({ target: node.target, failureSummary: node.failureSummary })) }));
  });
  return violations.map((item) => `${item.id}: ${item.help}\n${item.nodes.map((node) => `  ${node.target.join(" ")} — ${node.failureSummary ?? ""}`).join("\n")}`);
}
