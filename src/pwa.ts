import { registerSW } from "virtual:pwa-register";
import { reloadWhenCalm } from "./update-reload.ts";

/** How often an open page asks whether a new version was deployed. */
const UPDATE_INTERVAL_MS = 30 * 60 * 1000;

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  registerSW({
    immediate: true,
    // Without this the plugin reloads the page the moment a new version takes over.
    onNeedReload: () => reloadWhenCalm(),
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // The browser only checks sw.js on navigation. A home-screen app or a tab left
      // open never navigates, so check when it comes back to the front and on a timer.
      const check = () => {
        if (navigator.onLine === false) return;
        registration.update().catch(() => undefined);
      };
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
      setInterval(check, UPDATE_INTERVAL_MS);
    },
  });
}
