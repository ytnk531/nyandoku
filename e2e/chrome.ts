import { existsSync } from "node:fs";
import { chromium } from "playwright";

/**
 * The browser for e2e and visual checks.
 *
 * CHROME_PATH wins. Otherwise Playwright's own Chromium when it is installed (CI), and
 * /usr/bin/google-chrome when it is not (cloud sessions, where the Playwright CDN is blocked).
 * undefined means "let Playwright pick", which then fails with its usual install hint.
 */
export function chromePath(): string | undefined {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  try {
    if (existsSync(chromium.executablePath())) return undefined;
  } catch {
    // Playwright does not know its browser path on this platform: fall through.
  }
  return existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined;
}
