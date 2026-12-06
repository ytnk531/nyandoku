import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";

/**
 * `npm run visual-check`: screenshots of every scene in e2e/scenes.ts at phone to desktop sizes,
 * into .visual-check/ (gitignored), to look at with your own eyes. Not part of the e2e suite.
 * Builds and serves like e2e. One scene: `npm run visual-check -- -g ねこ部屋`.
 */
export default defineConfig({
  ...base,
  testMatch: "visual-check.shots.ts",
  retries: 0,
  reporter: "line",
  // Pixel 7 shoots at 2.6×; 1× keeps 110 pictures small enough to open.
  use: { ...base.use, deviceScaleFactor: 1 },
});
