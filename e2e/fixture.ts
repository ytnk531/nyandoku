import { test as base, expect } from "@playwright/test";
import { skipIntros } from "./seen.ts";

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
    // Which page load each request belongs to. A reload or goto cancels whatever the old page
    // was still fetching (a puzzle chunk, the favicon); on a slow runner that happens often and
    // is not a broken asset.
    let load = 0;
    const loadOf = new WeakMap<object, number>();
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) load += 1;
      loadOf.set(request, load);
    });
    page.on("requestfailed", (request) => {
      const reason = request.failure()?.errorText ?? "failed";
      if (offline && /ERR_|INTERNET_DISCONNECTED|Failed/i.test(reason)) return;
      if (reason === "net::ERR_ABORTED") {
        if ((loadOf.get(request) ?? load) < load) return;
        // An image whose load the browser cancels (the <img> left) is not a broken asset, nor is
        // the favicon, which the browser fetches on its own and drops when the page reloads.
        if (request.resourceType() === "image" || new URL(request.url()).pathname === "/favicon.png") return;
      }
      problems.push(`request failed: ${reason} ${request.url()}`);
    });
    page.on("response", (response) => {
      if (response.status() < 400) return;
      const type = response.request().resourceType();
      if (!["document", "script", "stylesheet", "fetch", "xhr"].includes(type)) return;
      problems.push(`HTTP ${response.status()} ${response.url()}`);
    });
    // Tests about the release-note or technique dialogs say so in their title and keep them.
    await skipIntros(page, { rules: false, notes: !testInfo.title.includes("新しくなった"), techniques: !testInfo.title.includes("手筋") });
    await run(page);
    if (problems.length > 0) {
      await testInfo.attach("browser-problems", { body: problems.join("\n"), contentType: "text/plain" });
    }
    expect(problems, problems.join("\n")).toEqual([]);
  },
});

export { expect };
