import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The layout sweep and the axe sweep only see what e2e/scenes.ts opens. Every screen (a route in
 * src/nav.ts) and every dialog (a component that uses ui/sheet) has to be named in some scene's
 * `covers`, or a new one would ship without either check.
 */
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const scenes = read("e2e/scenes.ts");
const covered = new Set([...scenes.matchAll(/covers: \[([^\]]*)\]/g)].flatMap((match) => [...match[1]!.matchAll(/"([^"]+)"/g)].map((name) => name[1]!)));

const routes = [...new Set([...read("src/nav.ts").matchAll(/\{ name: "(\w+)"/g)].map((match) => `route:${match[1]}`))];
const dialogs = readdirSync(new URL("../src/components", import.meta.url))
  .filter((file) => file.endsWith(".tsx") && /from "\.\/ui\/sheet\.tsx"/.test(read(`src/components/${file}`)))
  .map((file) => file.replace(/\.tsx$/, ""));

describe("e2e/scenes.ts", () => {
  it("finds the routes and dialogs to look for", () => {
    expect(routes).toContain("route:play");
    expect(dialogs).toContain("SettingsDialog");
  });

  it.each([...routes, ...dialogs])("opens %s in some scene", (name) => {
    expect(covered, `add a scene to e2e/scenes.ts with covers: ["${name}"]`).toContain(name);
  });
});
