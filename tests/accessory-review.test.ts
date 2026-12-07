/**
 * The accessory contact sheet's baseline only changes with a recorded look at it.
 *
 * A screenshot test freezes whatever was committed, good or bad: the collar-on-the-mouth baseline passed for
 * weeks. So every baseline in e2e/accessory-sheet.spec.ts-snapshots needs a line in docs/accessory-review.md
 * with its sha256 and what was checked in the per-cat images (.artifacts/e2e/accessories-<cat>.png).
 * `--update-snapshots` alone fails here until someone has looked.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const snapshots = resolve(root, "e2e/accessory-sheet.spec.ts-snapshots");

it("records a review for the current accessory contact sheet", () => {
  const review = readFileSync(resolve(root, "docs/accessory-review.md"), "utf8");
  const files = readdirSync(snapshots).filter((name) => name.endsWith(".png"));
  expect(files.length).toBeGreaterThan(0);
  for (const name of files) {
    const sha = createHash("sha256").update(readFileSync(resolve(snapshots, name))).digest("hex");
    const line = review.split("\n").find((entry) => entry.includes(sha));
    expect(line, `${name} ${sha}: look at .artifacts/e2e/accessories-*.png, then add a row to docs/accessory-review.md`).toBeDefined();
    // The row says what was looked at, not just the hash.
    expect(line!.replace(sha, "").replace(/[|`\s-]/g, "").length, `${name}: write what you checked`).toBeGreaterThan(20);
  }
});
