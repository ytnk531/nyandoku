/**
 * Safari (and every iOS browser, which all run WebKit) deletes a site's script-written storage
 * after about seven days of the site not being opened. localStorage and the IndexedDB mirror go
 * together, so a player who takes a week off loses everything. A web app added to the home
 * screen is exempt, and so is storage the browser has agreed to persist.
 * https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/
 */
export type BrowserFacts = { userAgent: string; maxTouchPoints: number; standalone: boolean };

export function mayEvictUnusedData({ userAgent, maxTouchPoints, standalone }: BrowserFacts): boolean {
  if (standalone) return false;
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (ios) return true;
  const macSafari = /Macintosh/.test(userAgent) && /Safari\//.test(userAgent) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(userAgent);
  return macSafari;
}

export function browserFacts(): BrowserFacts {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    standalone: nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true,
  };
}

/** True once the browser has agreed to keep this site's data. */
export async function storagePersisted(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) === true;
  } catch {
    return false;
  }
}
