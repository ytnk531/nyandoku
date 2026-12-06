import { describe, expect, it } from "vitest";
import { bandSeconds, countSteps, leastSquares, likingOf, logError, medianBand, parseCsv, spearman } from "../scripts/stats-report.ts";

const CSV = [
  "2,Path,Title,Event,UserAgent,Browser,System,Session,Bot,Referrer,Referrer scheme,Screen size,Location,FirstVisit,Date",
  '2,/level/001/start,,true,"Mozilla/5.0 (X, Y)",Chrome,Android,s1,0,,,,JP,true,2026-12-07T00:00:00Z',
  "2,/level/001/clear/1-2m,,true,ua,Chrome,Android,s1,0,,,,JP,false,2026-12-07T00:02:00Z",
  "2,/level/001/start,,true,ua,Chrome,Android,s2,0,,,,JP,true,2026-12-07T00:00:00Z",
  "2,/level/001/clear/3-5m,,true,ua,Chrome,Android,s2,0,,,,JP,false,2026-12-07T00:04:00Z",
  "2,/level/001/rate/good,,true,ua,Chrome,Android,s2,0,,,,JP,false,2026-12-07T00:04:00Z",
  "2,/level/001/stall/0-1m,,true,ua,Chrome,Android,s2,0,,,,JP,false,2026-12-07T00:04:00Z",
  "2,/level/001/start,,true,ua,Headless,Linux,s3,152,,,,US,true,2026-12-07T00:00:00Z",
  "2,/level/002/abc123/over,,true,ua,Chrome,Android,s1,0,,,,JP,false,2026-12-07T00:09:00Z",
  "2,/app/open/day-0,,true,ua,Chrome,Android,s1,0,,,,JP,true,2026-12-07T00:00:00Z",
].join("\n");

describe("stats report", () => {
  it("parses quoted CSV fields", () => {
    expect(parseCsv('a,"b, c","d ""e"""\n1,2,3')).toEqual([["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
  });

  it("counts level events per step and leaves bots out", () => {
    const steps = countSteps(CSV);
    expect(steps.get("step-1")).toMatchObject({ step: 1, starts: 2, clears: 2, overs: 0 });
    expect(steps.get("abc123")).toMatchObject({ step: 2, starts: 0, overs: 1 });
    expect(medianBand(steps.get("step-1")!.bands)).toBe("1-2m");
    expect(steps.get("step-1")!.stalls.get("0-1m")).toBe(1);
    expect(steps.get("step-1")!.ratings).toEqual({ good: 1, ok: 0, bad: 0 });
    expect(likingOf({ good: 3, ok: 1, bad: 1 })).toBeCloseTo(0.4);
  });

  it("reads bands and fits coefficients", () => {
    expect(bandSeconds("3-5m")).toBe(240);
    expect(bandSeconds("40m+")).toBe(3000);
    expect(bandSeconds("x")).toBeNull();
    const xs = [[1, 2], [2, 1], [3, 3], [4, 1]];
    const coef = leastSquares(xs, xs.map(([a, b]) => 5 * a! + 2 * b!))!;
    expect(coef[0]).toBeCloseTo(5);
    expect(coef[1]).toBeCloseTo(2);
    expect(leastSquares([[1, 2]], [3])).toBeNull();
    expect(logError([100, 200], [100, 200])).toBe(0);
    expect(spearman([1, 2, 3], [10, 20, 30])).toBe(1);
    expect(spearman([1, 2, 3], [30, 20, 10])).toBe(-1);
  });
});
