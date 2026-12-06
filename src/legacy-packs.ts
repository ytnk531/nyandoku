import catalogV3 from "./data/catalog-v3.json";
import catalogV4 from "./data/catalog-v4.json";
import catalogV5 from "./data/catalog-v5.json";
import { provideLegacyPacks, type LegacyPacks } from "./storage.ts";

/**
 * Old puzzle catalogs, needed only to carry clears forward from saves made
 * before the current pack. They are ~350 KB, so the app loads this module
 * on demand (see ensureLegacyPacks) instead of shipping it in the main bundle.
 */
export const LEGACY_PACKS: LegacyPacks = {
  oldCatalog: catalogV3 as LegacyPacks["oldCatalog"],
  fiftyPack: catalogV4 as LegacyPacks["fiftyPack"],
  thoughtfulPack: catalogV5 as LegacyPacks["thoughtfulPack"],
};

provideLegacyPacks(LEGACY_PACKS);
