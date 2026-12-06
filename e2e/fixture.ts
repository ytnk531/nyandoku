import { test as base, expect } from "@playwright/test";

/** Fail the test when the page throws, logs an error, or a puzzle chunk fails to load. */
export const test = base.extend({
  page: async ({ page }, run, testInfo) => {
    const problems: string[] = [];
    const offline = testInfo.title.includes("オフライン");
    page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      const text = message.text();
      if (offline && /Failed to fetch|net::ERR_|ServiceWorker/i.test(text)) return;
      if (/Blocked call to navigator\.vibrate/.test(text)) return;
      problems.push(`console: ${text}`);
    });
    page.on("requestfailed", (request) => {
      const reason = request.failure()?.errorText ?? "failed";
      if (offline && /ERR_|INTERNET_DISCONNECTED|Failed/i.test(reason)) return;
      // An image whose load the browser cancels (the page navigated or the <img> left) is not a broken asset.
      if (request.resourceType() === "image" && reason === "net::ERR_ABORTED") return;
      problems.push(`request failed: ${reason} ${request.url()}`);
    });
    page.on("response", (response) => {
      if (response.status() < 400) return;
      const type = response.request().resourceType();
      if (!["document", "script", "stylesheet", "fetch", "xhr"].includes(type)) return;
      problems.push(`HTTP ${response.status()} ${response.url()}`);
    });
    if (!testInfo.title.includes("新しくなった")) {
      await page.addInitScript(() => localStorage.setItem("nyandoku-notes-seen", "2026-12-06-teaching-hint"));
    }
    if (!testInfo.title.includes("手筋")) {
      await page.addInitScript(() => localStorage.setItem("nyandoku-techniques-seen", JSON.stringify(["lock", "attack", "count-2", "count-n"])));
    }
    await run(page);
    if (problems.length > 0) {
      await testInfo.attach("browser-problems", { body: problems.join("\n"), contentType: "text/plain" });
    }
    expect(problems, problems.join("\n")).toEqual([]);
  },
});

export { expect };
