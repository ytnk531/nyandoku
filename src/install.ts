import { useSyncExternalStore } from "react";

/**
 * Chrome and Edge offer to install the app through a `beforeinstallprompt` event that fires
 * once, early. Keep it so settings can offer "ホーム画面に追加" later. An installed app opens
 * full screen from the home screen, and its data is the least likely to be cleared.
 */
type InstallPrompt = Event & { prompt: () => Promise<unknown>; userChoice?: Promise<{ outcome: string }> };

let deferred: InstallPrompt | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function listenForInstallPrompt(): void {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallPrompt;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

export async function promptInstall(): Promise<void> {
  const event = deferred;
  if (!event) return;
  // The browser lets each event prompt once.
  deferred = null;
  notify();
  try {
    await event.prompt();
  } catch {
    // Dismissed or not allowed: nothing to do.
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCanInstall(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => deferred !== null,
    () => false,
  );
}

/**
 * iPhone and iPad Safari never fire beforeinstallprompt; adding to the home screen goes
 * through the share sheet. True there, when the page is not already opened from the home screen.
 */
export function isIosBrowserTab(nav: Navigator & { standalone?: boolean } = navigator): boolean {
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  return ios && nav.standalone !== true;
}
