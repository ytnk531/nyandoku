import { describe, expect, it } from "vitest";
import { bandSeconds, countSteps, fitEffortWeight, medianBand, parseCsv } from "../scripts/stats-report.ts";

const CSV = [
  "2,Path,Title,Event,UserAgent,Browser,System,Session,Bot,Referrer,Referrer scheme,Screen size,Location,FirstVisit,Date",
  '2,/level/001/start,,true,"Mozilla/5.0 (X, Y)",Chrome,Android,s1,0,,,,JP,true,2026-12-07T00:00:00Z',
  "2,/level/001/clear/1-2m,,true,ua,Chrome,Android,s1,0,,,,JP,false,2026-12-07T00:02:00Z",
  "2,/level/001/start,,true,ua,Chrome,Android,s2,0,,,,JP,true,2026-12-07T00:00:00Z",
  "2,/level/001/clear/3-5m,,true,ua,Chrome,Android,s2,0,,,,JP,false,2026-12-07T00:04:00Z",
  "2,/level/001/start,,true,ua,Headless,Linux,s3,152,,,,US,true,2026-12-07T00:00:00Z",
  "2,/level/002/over,,true,ua,Chrome,Android,s1,0,,,,JP,false,2026-12-07T00:09:00Z",
  "2,/app/open/day-0,,true,ua,Chrome,Android,s1,0,,,,JP,true,2026-12-07T00:00:00Z",
].join("\n");

describe("stats report", () => {
  it("parses quoted CSV fields", () => {
    expect(parseCsv('a,"b, c","d ""e"""\n1,2,3')).toEqual([["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
  });

  it("counts level events per step and leaves bots out", () => {
    const steps = countSteps(CSV);
    expect(steps.get(1)).toMatchObject({ starts: 2, clears: 2, overs: 0 });
    expect(steps.get(2)).toMatchObject({ starts: 0, overs: 1 });
    expect(medianBand(steps.get(1)!.bands)).toBe("1-2m");
  });

  it("reads bands and fits the effort weight", () => {
    expect(bandSeconds("3-5m")).toBe(240);
    expect(bandSeconds("40m+")).toBe(3000);
    expect(bandSeconds("x")).toBeNull();
    expect(fitEffortWeight([{ actual: 130, rest: 30, effort: 4 }, { actual: 230, rest: 30, effort: 8 }])).toBeCloseTo(25);
  });
});
