import { describe, expect, it } from "vitest";
import { stallOf } from "../src/storage.ts";

describe("stall progress kept with a board", () => {
  it("reads what fits the board's clock", () => {
    expect(stallOf({ elapsedMs: 600_000, stall: { since: 420_000, longest: 300_000 } })).toEqual({ since: 420_000, longest: 300_000 });
  });

  it("drops boards without it or with numbers past the clock", () => {
    expect(stallOf({ elapsedMs: 600_000 })).toBeNull();
    expect(stallOf({ elapsedMs: 600_000, stall: { since: 700_000, longest: 0 } })).toBeNull();
    expect(stallOf({ elapsedMs: 600_000, stall: { since: 0, longest: 900_000 } })).toBeNull();
    expect(stallOf({ elapsedMs: 600_000, stall: { since: -1, longest: 0 } })).toBeNull();
    expect(stallOf({ elapsedMs: 600_000, stall: { since: Number.NaN, longest: 0 } })).toBeNull();
    expect(stallOf({ elapsedMs: 600_000, stall: "x" as never })).toBeNull();
  });
});
