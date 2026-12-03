import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const tokenPath = process.env.DEED_TOKEN_FILE ?? "/cursor/stores/self/deed-page-token";
const token = readFileSync(tokenPath, "utf8").trim();
if (!token) throw new Error("deploy token is empty");

const packed = spawnSync("tar", ["-C", "dist", "-czf", "-", "."], { maxBuffer: 8 * 1024 * 1024 });
if (packed.status !== 0) {
  throw new Error(packed.stderr.toString("utf8").slice(0, 500) || "tar failed");
}
if (packed.stdout.length > 4 * 1024 * 1024) {
  throw new Error(`archive is ${packed.stdout.length} bytes, over the 4MB cap`);
}

const response = await fetch("https://deed.page/v1/sites/nyandoku", {
  method: "PUT",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/gzip",
  },
  body: packed.stdout,
});
const body = await response.text();
if (!response.ok) {
  console.error(`deploy failed: HTTP ${response.status}`);
  console.error(body.slice(0, 400));
  process.exit(1);
}
console.log(`deployed HTTP ${response.status} version ${response.headers.get("x-deed-version") ?? "unknown"}`);
