export type AppEnv = "development" | "staging" | "production";

export function appEnvFrom(value: string | undefined): AppEnv {
  if (value === "development" || value === "staging") return value;
  return "production";
}

/** Production keeps the original key so existing saves stay put. */
export function storagePrefix(env: AppEnv): string {
  if (env === "staging") return "nyandoku-stg";
  if (env === "development") return "nyandoku-dev";
  return "nyandoku";
}

export function envBadge(env: AppEnv): "DEV" | "STG" | null {
  if (env === "development") return "DEV";
  if (env === "staging") return "STG";
  return null;
}

/** Dev and staging builds pass "1". Production leaves it unset. */
export function unlockAllFrom(value: string | undefined): boolean {
  return value === "1";
}

export const APP_ENV: AppEnv = appEnvFrom(import.meta.env.VITE_NYANDOKU_ENV);
export const UNLOCK_ALL = unlockAllFrom(import.meta.env.VITE_UNLOCK_ALL);
export const STORAGE_PREFIX = storagePrefix(APP_ENV);
export const STORAGE_KEY = `${STORAGE_PREFIX}-save-v3`;
/** Left in place after migration. Do not delete it. */
export const LEGACY_SAVE_KEY = `${STORAGE_PREFIX}-save-v2`;
export const RULES_KEY = `${STORAGE_PREFIX}-rules-seen`;
export const NOTES_KEY = `${STORAGE_PREFIX}-notes-seen`;
/** JSON list of techniques whose introduction the player has seen. */
export const TECHNIQUES_KEY = `${STORAGE_PREFIX}-techniques-seen`;
export const ENV_BADGE = envBadge(APP_ENV);
