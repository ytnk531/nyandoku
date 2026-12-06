import { describe, expect, it, vi } from "vitest";
import { reloadWhenCalm } from "../src/update-reload.ts";

function fakePage(visibility: DocumentVisibilityState) {
  const doc = Object.assign(new EventTarget(), { visibilityState: visibility });
  const win = new EventTarget();
  return { doc, win };
}

describe("reloadWhenCalm", () => {
  it("reloads at once when the page is in the background", () => {
    const { doc, win } = fakePage("hidden");
    const reload = vi.fn();
    reloadWhenCalm(reload, doc as unknown as Document, win as unknown as Window);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("waits while the player is on the page, then reloads when they change screens", () => {
    const { doc, win } = fakePage("visible");
    const reload = vi.fn();
    reloadWhenCalm(reload, doc as unknown as Document, win as unknown as Window);
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(reload).not.toHaveBeenCalled();
    win.dispatchEvent(new Event("hashchange"));
    win.dispatchEvent(new Event("hashchange"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads once the page goes to the background", () => {
    const { doc, win } = fakePage("visible");
    const reload = vi.fn();
    reloadWhenCalm(reload, doc as unknown as Document, win as unknown as Window);
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    win.dispatchEvent(new Event("hashchange"));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
