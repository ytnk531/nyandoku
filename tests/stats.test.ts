import { afterEach, describe, expect, it, vi } from "vitest";
import { boardKey, countOpen, count, countUrl, dayBand, levelPath, setStatsSender, shouldAsk, statsSite, timeBand, writeConsent } from "../src/stats.ts";

const SITE = "https://example.goatcounter.com";

afterEach(() => setStatsSender(null));

describe("opt-in anonymous counts", () => {
  it("takes only an https origin as the site", () => {
    expect(statsSite(undefined)).toBeNull();
    expect(statsSite(" ")).toBeNull();
    expect(statsSite("http://example.goatcounter.com")).toBeNull();
    expect(statsSite("https://example.goatcounter.com/count")).toBe(SITE);
  });

  it("asks only with a site, no answer yet and a few clears", () => {
    expect(shouldAsk(3, SITE, null)).toBe(true);
    expect(shouldAsk(2, SITE, null)).toBe(false);
    expect(shouldAsk(10, null, null)).toBe(false);
    expect(shouldAsk(10, SITE, "no")).toBe(false);
  });

  it("names paths by ladder step, with coarse time bands", () => {
    expect(levelPath(23, "start")).toBe("/level/023/start");
    expect(levelPath(23, "clear", 4 * 60000)).toBe("/level/023/clear/3-5m");
    expect(levelPath(23, "stall", 90000, "k3x9ab")).toBe("/level/023/k3x9ab/stall/1-2m");
    expect(levelPath(23, "start", undefined, "k3x9ab")).toBe("/level/023/k3x9ab/start");
    expect(boardKey("0,0,1#1")).toMatch(/^[0-9a-z]{6}$/);
    expect(levelPath("daily", "clear", 30000)).toBe("/daily/clear/0-1m");
    expect(timeBand(45 * 60000)).toBe("40m+");
    expect(dayBand(0)).toBe("day-0");
    expect(dayBand(5)).toBe("day-3-6");
    expect(dayBand(400)).toBe("day-30+");
    const url = new URL(countUrl(SITE, "/level/001/start"));
    expect(url.origin + url.pathname).toBe(`${SITE}/count`);
    expect(url.searchParams.get("p")).toBe("/level/001/start");
    expect(url.searchParams.get("e")).toBe("true");
  });

  it("sends nothing until the player says yes, and opens count once a day", () => {
    const sent: string[] = [];
    setStatsSender((url) => sent.push(new URL(url).searchParams.get("p")!));
    expect(count("/level/001/start", SITE)).toBe(false);
    writeConsent("no");
    expect(count("/level/001/start", SITE)).toBe(false);
    writeConsent("yes");
    expect(count("/level/001/start", SITE)).toBe(true);
    expect(count("/level/001/start", null)).toBe(false);
    expect(sent).toEqual(["/level/001/start"]);
  });

  it("does not count opens when the build has no site", () => {
    writeConsent("yes");
    expect(countOpen("2026-12-01T00:00:00.000Z", new Date("2026-12-06T12:00:00Z"))).toBe(false);
  });
});

describe("the longest stall", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("goes with a ladder clear, in the clear-time bands, and a rating goes on its own", async () => {
    vi.stubEnv("VITE_STATS_SITE", SITE);
    vi.resetModules();
    const stats = await import("../src/stats.ts");
    const playlog = await import("../src/playlog.ts");
    stats.writeConsent("yes");
    const sent: string[] = [];
    stats.setStatsSender((url) => sent.push(new URL(url).searchParams.get("p") ?? ""));
    playlog.logPlay({ id: "normal-1", difficulty: "normal", level: 1, size: 6, stableId: "s" }, "w", 90_000, 240_000);
    stats.setStatsSender(null);
    expect(sent.some((path) => /^\/level\/\d{3}\/\w+\/clear\/3-5m$/.test(path))).toBe(true);
    expect(sent.some((path) => /^\/level\/\d{3}\/\w+\/stall\/1-2m$/.test(path))).toBe(true);
    sent.length = 0;
    stats.setStatsSender((url) => sent.push(new URL(url).searchParams.get("p") ?? ""));
    playlog.logPlay({ id: "normal-1", difficulty: "normal", level: 1, size: 6, stableId: "s" }, "a", "good");
    stats.setStatsSender(null);
    expect(sent).toEqual([expect.stringMatching(/^\/level\/\d{3}\/\w+\/rate\/good$/)]);
  });
});
