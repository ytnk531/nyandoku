import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:4318",
    ...devices["Pixel 7"],
  },
  webServer: {
    command: "npm run build && npm run preview -- --host 127.0.0.1 --port 4318 --strictPort",
    url: "http://127.0.0.1:4318",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
