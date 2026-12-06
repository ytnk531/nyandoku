interface ImportMetaEnv {
  readonly VITE_NYANDOKU_ENV?: string;
  readonly VITE_UNLOCK_ALL?: string;
  readonly VITE_FEEDBACK_ENDPOINT?: string;
  readonly VITE_COMMIT?: string;
  /** Origin of the GoatCounter site for opt-in anonymous counts, e.g. https://nyandoku.goatcounter.com. Unset: never asked, nothing sent. */
  readonly VITE_STATS_SITE?: string;
}
