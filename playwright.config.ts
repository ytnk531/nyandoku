import { defineConfig, devices } from "@playwright/test";
import { chromePath } from "./e2e/chrome.ts";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  // Tests, not files, are the unit for workers and CI shards, so the two shards come out even
  // (whole files left one shard a minute longer). Every test must stand alone.
  fullyParallel: true,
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
