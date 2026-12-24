import { expect, test } from "./fixture.ts";
import { EVERY_SCENE } from "./scenes.ts";
import { skipIntros } from "./seen.ts";

/**
 * On an iPhone added to the home screen the page runs edge to edge (viewport-fit=cover):
 * the notch, the home bar and, in landscape, the camera side take part of the screen.
 * Buttons in dialogs and the side dock must stay clear of them.
 */
type Insets = { top: number; right: number; bottom: number; left: number };

const CASES: { scene: string; width: number; height: number; insets: Insets; area: string }[] = [
  { scene: "設定", width: 390, height: 844, insets: { top: 47, right: 0, bottom: 34, left: 0 }, area: "[role=dialog]" },
  { scene: "遊び方", width: 390, height: 844, insets: { top: 47, right: 0, bottom: 34, left: 0 }, area: "[role=dialog]" },
  { scene: "設定", width: 844, height: 390, insets: { top: 0, right: 47, bottom: 21, left: 47 }, area: "[role=dialog]" },
  { scene: "クリア", width: 844, height: 390, insets: { top: 0, right: 47, bottom: 21, left: 47 }, area: "[data-testid=action-dock] > div" },
];

for (const { scene, width, height, insets, area } of CASES) {
  test(`${scene} ${width}×${height} のボタンが画面の欠けた所にかからない`, async ({ page }) => {
    const found = EVERY_SCENE.find((item) => item.name === scene);
    if (!found) throw new Error(`no scene ${scene}`);
    await page.setViewportSize({ width, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
    await skipIntros(page, found.skip);
    await found.open(page);
    await expect(page.locator(area).first()).toBeVisible();
    await page.waitForTimeout(400);
    const area0 = page.locator(area).first();
    const frame = (await area0.boundingBox())!;
    expect.soft(frame.y + frame.height, "下端").toBeLessThanOrEqual(height - insets.bottom);
    expect.soft(frame.y, "上端").toBeGreaterThanOrEqual(insets.top);
    const boxes = await area0.locator("button:visible").evaluateAll((buttons) =>
      buttons.map((button) => {
        const box = button.getBoundingClientRect();
        return { name: button.textContent?.trim() || button.getAttribute("aria-label") || "", left: box.left, right: box.right, top: box.top, bottom: box.bottom };
      }),
    );
    expect(boxes.length).toBeGreaterThan(0);
    // Buttons scrolled out of a long sheet are clipped by it; check the ones in view.
    const inView = boxes.filter((box) => box.top >= frame.y && box.bottom <= frame.y + frame.height);
    expect(inView.length).toBeGreaterThan(0);
    for (const box of inView) {
      expect.soft(box.left, `${box.name} の左端`).toBeGreaterThanOrEqual(insets.left);
      expect.soft(box.right, `${box.name} の右端`).toBeLessThanOrEqual(width - insets.right);
    }
  });
}
