import { defineConfig, devices } from "@playwright/test";
import { chromePath } from "./e2e/chrome.ts";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  // GitHub's runners have 2 cores, where Playwright would pick 1 worker. The tests mostly wait
  // on the page, so 2 workers fit and cut the e2e job's time.
  workers: process.env.CI ? 2 : undefined,
  // Failures show up as annotations on the commit, beside the usual log.
  reporter: process.env.CI ? [["github"], ["dot"]] : "list",
  use: {
    baseURL: "http://127.0.0.1:4318",
    ...devices["Pixel 7"],
    // Cloud sessions can't download Playwright's Chromium; fall back to the system Chrome there.
    launchOptions: { executablePath: chromePath() },
  },
  webServer: {
    command: "npm run build && npm run preview -- --host 127.0.0.1 --port 4318 --strictPort",
    url: "http://127.0.0.1:4318",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
