/** The Firebase project's sign-in domain (src/sync/config.ts). Kept apart so vite.config.ts can read it. */
export const FIREBASE_AUTH_DOMAIN = "nyandoku-58f2d.firebaseapp.com";

/** Origins the browser must be allowed to reach for sign-in and sync (the CSP in vite.config.ts). */
export const SYNC_ORIGINS = {
  connect: ["https://identitytoolkit.googleapis.com", "https://securetoken.googleapis.com", "https://firestore.googleapis.com"],
  frame: [`https://${FIREBASE_AUTH_DOMAIN}`],
  script: ["https://apis.google.com"],
} as const;
