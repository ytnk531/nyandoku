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

export const APP_ENV: AppEnv = appEnvFrom(import.meta.env.VITE_NYANDOKU_ENV);
export const STORAGE_PREFIX = storagePrefix(APP_ENV);
export const STORAGE_KEY = `${STORAGE_PREFIX}-save-v2`;
export const RULES_KEY = `${STORAGE_PREFIX}-rules-seen`;
export const NOTES_KEY = `${STORAGE_PREFIX}-notes-seen`;
export const ENV_BADGE = envBadge(APP_ENV);
