import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { openLevelCount, unlockedCount } from "../src/game/catalog.ts";
import { unlockAllFrom } from "../src/env.ts";

describe("unlock all", () => {
  it("stays off unless the build flag is exactly 1", () => {
    expect(unlockAllFrom(undefined)).toBe(false);
    expect(unlockAllFrom("")).toBe(false);
    expect(unlockAllFrom("true")).toBe(false);
    expect(unlockAllFrom("1")).toBe(true);
  });

  it("keeps the production ladder and opens every level only when asked", () => {
    expect(unlockedCount(161, 0)).toBe(10);
    expect(openLevelCount(161, 0, false)).toBe(10);
    expect(openLevelCount(161, 1, false)).toBe(15);
    expect(openLevelCount(402, 79, false)).toBe(402);
    expect(openLevelCount(161, 0, true)).toBe(161);
    expect(openLevelCount(402, 0, true)).toBe(402);
  });

  it("sets the flag on dev and staging builds only", () => {
    const scripts = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> };
    expect(scripts.scripts.build).not.toContain("VITE_UNLOCK_ALL");
    expect(scripts.scripts["build:dev"]).toContain("VITE_UNLOCK_ALL=1");
    expect(scripts.scripts["build:stg"]).toContain("VITE_UNLOCK_ALL=1");
    expect(scripts.scripts["build:dev"]).toContain("VITE_NYANDOKU_ENV=development");
    expect(scripts.scripts["build:stg"]).toContain("VITE_NYANDOKU_ENV=staging");
  });
});
