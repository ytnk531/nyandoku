import { APP_ENV } from "../env.ts";
import { FIREBASE_AUTH_DOMAIN } from "./origins.ts";

/**
 * The Firebase web app (project nyandoku-58f2d, owned by the game's owner). These values are
 * public by design: every browser that signs in receives them. What protects the saves is the
 * Firestore rules in firestore.rules (each player reads and writes only their own document).
 */
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCE0p3u-U9eqebQlsjM5agfELVh0afFBr4",
  authDomain: FIREBASE_AUTH_DOMAIN,
  projectId: "nyandoku-58f2d",
  appId: "1:164487856445:web:10029b70ad3f94785ac554",
} as const;

/** One Firebase project serves all three sites; each keeps its saves under its own path. */
export const CLOUD_ENV = APP_ENV === "development" ? "dev" : APP_ENV === "staging" ? "stg" : "prod";
