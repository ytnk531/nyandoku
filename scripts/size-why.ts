/**
 * What fills the entry chunk: builds once with source maps into .artifacts/size-why/ and adds up,
 * per source file (or per npm package), the minified bytes the map gives it. Use it when
 * `npm run size` says the entry chunk is near or over its budget, to see what to lazy-load.
 *
 *   npm run size:why            # top 25
 *   npm run size:why -- 50      # top 50
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";

const OUT = ".artifacts/size-why";
const top = Number(process.argv[2] ?? 25);

const build = spawnSync("npx", ["vite", "build", "--sourcemap", "--outDir", OUT, "--emptyOutDir", "--logLevel", "error"], { stdio: "inherit" });
if (build.status !== 0) process.exit(build.status ?? 1);

const html = readFileSync(`${OUT}/index.html`, "utf8");
const entry = /<script[^>]+src="\/?assets\/([^"]+\.js)"/.exec(html)?.[1];
if (!entry || !readdirSync(`${OUT}/assets`).includes(`${entry}.map`)) throw new Error("入口のチャンクかそのソースマップが見つかりません");
const code = readFileSync(`${OUT}/assets/${entry}`, "utf8");
const map = JSON.parse(readFileSync(`${OUT}/assets/${entry}.map`, "utf8")) as { sources: string[]; mappings: string };

const owner = (source: string) => {
  const inPackage = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(source);
  if (inPackage) return inPackage[1]!;
  return source.replace(/^(\.\.\/)+/, "").replace(/^.*?\/(src|public)\//, "$1/");
};

// Decode the mappings (base64 VLQ) and give each run of generated characters to its source.
const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const bytes = new Map<string, number>();
/** Data files gzip far better than code: their own gzip size, not a share of the chunk's. */
const ownGzip = new Map<string, number>();
const lines = code.split("\n");
let source = 0;
map.mappings.split(";").forEach((group, lineIndex) => {
  const line = lines[lineIndex] ?? "";
  let column = 0;
  const segments: { column: number; source: number | null }[] = [];
  for (const segment of group.split(",")) {
    if (!segment) continue;
    const values: number[] = [];
    let value = 0;
    let shift = 0;
    for (const char of segment) {
      const digit = BASE64.indexOf(char);
      value += (digit & 31) << shift;
      if (digit & 32) shift += 5;
      else {
        values.push(value & 1 ? -(value >> 1) : value >> 1);
        value = 0;
        shift = 0;
      }
    }
    column += values[0] ?? 0;
    if (values.length >= 4) {
      source += values[1] ?? 0;
      segments.push({ column, source });
    } else segments.push({ column, source: null });
  }
  segments.forEach((segment, index) => {
    const end = segments[index + 1]?.column ?? line.length;
    const name = segment.source === null ? "(no source)" : owner(map.sources[segment.source] ?? "?");
    bytes.set(name, (bytes.get(name) ?? 0) + Buffer.byteLength(line.slice(segment.column, end)));
  });
});

// JSON modules come through with no mapping: find the data files whose text is in the chunk.
for (const folder of ["src/data", "docs/release-notes"]) {
  if (!existsSync(folder)) continue;
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".json"))) {
    const compact = JSON.stringify(JSON.parse(readFileSync(`${folder}/${file}`, "utf8")));
    if (compact.length < 200) continue;
    // Several catalogs start alike: the middle and the end must be there too.
    const middle = Math.floor(compact.length / 2);
    if (![compact.slice(0, 80), compact.slice(middle, middle + 80), compact.slice(-80)].every((probe) => code.includes(probe))) continue;
    const size = Buffer.byteLength(compact);
    bytes.set(`${folder}/${file}`, size);
    ownGzip.set(`${folder}/${file}`, gzipSync(compact).length);
    bytes.set("(no source)", Math.max(0, (bytes.get("(no source)") ?? 0) - size));
  }
}

const total = Buffer.byteLength(code);
const gzip = gzipSync(code).length;
console.log(`入口 ${entry}: ${(total / 1024).toFixed(1)} kB（gzip ${(gzip / 1024).toFixed(1)} kB）`);
console.log("中身（圧縮前の大きさ。gzip はデータのファイルならそれだけを圧縮した大きさ、コードは割合で按分したおおよそ）");
for (const [name, size] of [...bytes].sort((a, b) => b[1] - a[1]).slice(0, top)) {
  console.log(`${(size / 1024).toFixed(1).padStart(7)} kB  ~${((ownGzip.get(name) ?? (size / total) * gzip) / 1024).toFixed(1).padStart(5)} kB gz  ${name}`);
}
