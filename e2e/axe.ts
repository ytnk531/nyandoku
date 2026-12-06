import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { Page } from "@playwright/test";

/** axe-core, injected with page.evaluate (not subject to the page's CSP, unlike a <script> tag). */
export const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

type Violation = { id: string; help: string; nodes: { target: string[]; failureSummary?: string }[] };

/** WCAG 2.x A/AA and 2.2 AA plus axe's best practices, as one line per violation. Load AXE_SOURCE first. */
export async function axeReport(page: Page): Promise<string[]> {
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: Violation[] }> } }).axe;
    const result = await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] });
    return result.violations.map((item) => ({ id: item.id, help: item.help, nodes: item.nodes.slice(0, 3).map((node) => ({ target: node.target, failureSummary: node.failureSummary })) }));
  });
  return violations.map((item) => `${item.id}: ${item.help}\n${item.nodes.map((node) => `  ${node.target.join(" ")} — ${node.failureSummary ?? ""}`).join("\n")}`);
}

/** Runs axe on the page as it is now. */
export async function axeOf(page: Page): Promise<string[]> {
  await page.evaluate(AXE_SOURCE);
  return axeReport(page);
}
