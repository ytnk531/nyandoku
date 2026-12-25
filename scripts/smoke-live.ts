/**
 * Opens a published site in a real browser, the way a new player would, right after a deploy:
 * home renders, a puzzle opens (its lazy chunk loads), the Service Worker registers and installs, and no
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
/** Google's sign-in script now and then reports to itself; our content policy blocks that on purpose, and sign-in works without it. */
const BEACON = /https:\/\/apis\.google\.com\/js\/gen_204/;

async function visit(): Promise<string[]> {
  const browser = await chromium.launch({ executablePath: chromePath() });
  const problems: string[] = [];
  try {
    const context = await browser.newContext({ ...devices["Pixel 7"] });
    const page = await context.newPage();
    page.on("console", (message) => {
      if (message.type() === "error" && !BEACON.test(message.text())) problems.push(`console: ${message.text()}`);
    });
    page.on("pageerror", (error) => problems.push(`script error: ${error.message}`));
    page.on("requestfailed", (request) => {
      // A request cut off because the page moved on is not a failure of the site.
      if (request.failure()?.errorText.includes("ERR_ABORTED")) return;
      if (BEACON.test(request.url())) return;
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

    // ねこの裏口 is a second page (ura.html), which only the live host can show it serves.
    await page.goto(new URL("/ura.html#/nanpure/1", site).href);
    await page.getByTestId("ura-board").waitFor({ timeout: 30_000 });
    console.log("ok ura.html");
    await page.goto(new URL(`/#/play/${PUZZLE}`, site).href);

    // Right after a publish deed.page serves the ~2 MB precache cold, and the first install has
    // taken over a minute, so waiting for "active" cost minutes per deploy. What can break is the
    // worker failing to register or its install failing (it turns redundant, e.g. a precached
    // file 404s). So: registered within 20 s, and not redundant; active is not awaited past 45 s.
    const worker = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return "unsupported";
      const started = Date.now();
      for (;;) {
        const registration = await navigator.serviceWorker.getRegistration();
        const elapsed = Date.now() - started;
        if (registration?.active) return "active";
        const pending = registration?.installing ?? registration?.waiting;
        if (!registration && elapsed > 20_000) return "not registered after 20 s";
        if (registration && !pending) return "install failed (no worker left)";
        if (pending?.state === "redundant") return "install failed (redundant)";
        if (elapsed > 45_000) return `still ${pending?.state ?? "installing"}`;
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    });
    if (worker === "active") console.log("ok service worker");
    else if (worker.startsWith("still ")) console.log(`ok service worker registered (${worker} after 45 s)`);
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
