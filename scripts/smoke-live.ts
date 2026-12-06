/**
 * Opens a published site in a real browser, the way a new player would, right after a deploy:
 * home renders, a puzzle opens (its lazy chunk loads), the Service Worker takes over, and no
 * script error, failed request or 4xx/5xx from the site shows up. vite preview in e2e is not
 * deed.page: headers, MIME types and paths can differ there, and only this sees them.
 *
 *   npx tsx scripts/smoke-live.ts --url=https://nyandoku-stg.deed.page/
 *
 * CI runners have Google Chrome, so no Playwright browser download is needed (e2e/chrome.ts).
 * Nothing is counted: the stats code ignores an automated browser.
 */
import { chromium, devices } from "playwright";
import { chromePath } from "../e2e/chrome.ts";
import { skipIntros } from "../e2e/seen.ts";

const url = process.argv.find((arg) => arg.startsWith("--url="))?.slice("--url=".length);
if (!url) {
  console.error("使い方: tsx scripts/smoke-live.ts --url=https://nyandoku-stg.deed.page/");
  process.exit(2);
}
const site: string = url;
const origin = new URL(site).origin;
const PUZZLE = "normal-1";

async function visit(): Promise<string[]> {
  const browser = await chromium.launch({ executablePath: chromePath() });
  const problems: string[] = [];
  try {
    const context = await browser.newContext({ ...devices["Pixel 7"] });
    const page = await context.newPage();
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(`console: ${message.text()}`);
    });
    page.on("pageerror", (error) => problems.push(`script error: ${error.message}`));
    page.on("requestfailed", (request) => {
      // A request cut off because the page moved on is not a failure of the site.
      if (request.failure()?.errorText.includes("ERR_ABORTED")) return;
      problems.push(`request failed: ${request.url()} (${request.failure()?.errorText ?? "?"})`);
    });
    page.on("response", (response) => {
      if (response.status() >= 400 && response.url().startsWith(origin)) problems.push(`HTTP ${response.status()}: ${response.url()}`);
    });
    await skipIntros(page);

    await page.goto(site, { waitUntil: "load" });
    await page.getByTestId("home-screen").waitFor({ timeout: 30_000 });
    console.log(`ok home ${site}`);

    await page.goto(new URL(`#/play/${PUZZLE}`, site).href);
    await page.getByTestId("board").waitFor({ timeout: 30_000 });
    console.log(`ok puzzle ${PUZZLE}`);

    const worker = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return "unsupported";
      const ready = navigator.serviceWorker.ready.then((registration) => (registration.active ? "active" : "no active worker"));
      return Promise.race([ready, new Promise<string>((resolve) => setTimeout(() => resolve("not ready after 60 s"), 60_000))]);
    });
    if (worker === "active") console.log("ok service worker");
    else problems.push(`service worker: ${worker}`);
    await page.waitForLoadState("networkidle");
  } catch (error) {
    problems.push(error instanceof Error ? error.message.split("\n")[0]! : String(error));
  } finally {
    await browser.close();
  }
  return problems;
}

// Once more after 30 s when it fails: another commit's deploy may have been switching files.
let problems = await visit();
if (problems.length > 0) {
  console.log(`first try: ${problems.join(" / ")}; again in 30 s`);
  await new Promise((resolve) => setTimeout(resolve, 30_000));
  problems = await visit();
}
if (problems.length > 0) {
  for (const problem of problems) console.log(`::error title=公開後の確認 ${origin}::${problem}`);
  process.exit(1);
}
console.log(`smoke ok ${origin}`);
