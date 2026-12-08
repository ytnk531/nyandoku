import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import { chromePath } from "./e2e/chrome.ts";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  // Tests, not files, are the unit for workers and CI shards, so the two shards come out even
  // (whole files left one shard a minute longer). Every test must stand alone.
  fullyParallel: true,
  // On CI a failed test runs once more. Four sessions push to main through the night, and one
  // timing slip on the slower runner shouldn't stop every deploy. A test that passes only on the
  // retry still shows up as "flaky" in the summary and as an annotation on the commit: fix it,
  // don't get used to it. Locally nothing is retried, so flakes stay loud while writing tests.
  retries: process.env.CI ? 1 : 0,
  // A test.only left in a commit would quietly run one test and skip the rest on CI.
  forbidOnly: !!process.env.CI,
  // Failures show up as annotations on the commit, beside the usual log.
  reporter: process.env.CI ? [["github"], ["dot"]] : "list",
  use: {
    baseURL: "http://127.0.0.1:4318",
    ...devices["Pixel 7"],
    // Cloud sessions can't download Playwright's Chromium; fall back to the system Chrome there.
    // The same fonts locally and on CI (e2e/fonts.conf): text that fits here fits there.
    launchOptions: { executablePath: chromePath(), env: { ...process.env, FONTCONFIG_FILE: fileURLToPath(new URL("./e2e/fonts.conf", import.meta.url)) } },
  },
  webServer: {
    command: "npm run build && npm run preview -- --host 127.0.0.1 --port 4318 --strictPort",
    url: "http://127.0.0.1:4318",
    reuseExistingServer: false,
    timeout: 180_000,
    // A stats site, so the settings row and the consent question are on screen in e2e as in
    // production. Nothing is ever sent: the app counts nothing from an automated browser, and
    // .invalid never resolves. A release build keeps its real site. VITE_SYNC_FAKE keeps
    // cross-device sync in the browser (src/sync/fake.ts) instead of reaching Firebase.
    env: { VITE_STATS_SITE: process.env.VITE_STATS_SITE || "https://stats.invalid", VITE_SYNC_FAKE: "1" },
  },
});
