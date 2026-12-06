import { describe, expect, it } from "vitest";
import { retryAfterMs, testsVerdict, type Job } from "../scripts/deploy-plan.ts";

const job = (name: string, status: string, conclusion: string | null = null): Job => ({ name, status, conclusion });

describe("testsVerdict", () => {
  it("passes when checks and every e2e shard succeeded, whatever the deploys do", () => {
    expect(testsVerdict([job("checks", "completed", "success"), job("e2e (1)", "completed", "success"), job("e2e (2)", "completed", "success"), job("deploy staging", "queued")])).toBe("passed");
  });
  it("fails as soon as one shard fails, even while others run", () => {
    expect(testsVerdict([job("checks", "in_progress"), job("e2e (1)", "completed", "failure"), job("e2e (2)", "in_progress")])).toBe("failed");
  });
  it("counts a cancelled test job as failed", () => {
    expect(testsVerdict([job("checks", "completed", "success"), job("e2e (1)", "completed", "cancelled")])).toBe("failed");
  });
  it("is still running until every test job is done", () => {
    expect(testsVerdict([job("checks", "completed", "success"), job("e2e (1)", "queued")])).toBe("running");
    expect(testsVerdict([])).toBe("running");
  });
});

describe("retryAfterMs", () => {
  it("uses the Retry-After header first", () => {
    expect(retryAfterMs("30", '{"retry_after": 447}')).toBe(35_000);
  });
  it("falls back to deed.page's JSON body", () => {
    expect(retryAfterMs(null, '{"code":"rate_limited","retry_after":447}')).toBe(452_000);
  });
  it("waits 5 minutes when neither says", () => {
    expect(retryAfterMs(null, "Too Many Requests")).toBe(300_000);
    expect(retryAfterMs("soon", "{}")).toBe(300_000);
  });
});
