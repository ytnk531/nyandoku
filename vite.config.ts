import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig, type Plugin } from "vite";
import { SYNC_ORIGINS } from "./src/sync/origins.ts";

const appEnv = process.env.VITE_NYANDOKU_ENV === "development" || process.env.VITE_NYANDOKU_ENV === "staging" ? process.env.VITE_NYANDOKU_ENV : "production";
const envLabel = appEnv === "development" ? "DEV" : appEnv === "staging" ? "STG" : "";
const unlockAll = process.env.VITE_UNLOCK_ALL === "1";
const levelSample = fileURLToPath(new URL(unlockAll ? "./src/level-sample/enabled.tsx" : "./src/level-sample/disabled.tsx", import.meta.url));
const accessorySheet = fileURLToPath(new URL(appEnv === "production" ? "./src/debug/sheet-disabled.tsx" : "./src/debug/sheet-enabled.tsx", import.meta.url));

// Which build this is, shown at the foot of the settings and on the crash screen so a player can
// say which version they run (a service worker can keep an old one for a while).
const commit = (process.env.VITE_COMMIT ?? spawnSync("git", ["rev-parse", "--short=7", "HEAD"], { encoding: "utf8" }).stdout ?? "").trim() || "local";

const SITE_URL = "https://nyandoku.deed.page/";
const DESCRIPTION = "行・列・色エリアにねこを1匹ずつ。斜めにもふれない、スマホ向けのロジックパズル。";

// The host (deed.page, behind Cloudflare) injects Cloudflare Web Analytics
// into every page. Keep it working as it did before the policy existed.
const HOST_ANALYTICS_SCRIPT = "https://static.cloudflareinsights.com";
const HOST_ANALYTICS_BEACON = "https://cloudflareinsights.com";

function originOf(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

/** The feedback endpoint and the opt-in counting site (src/stats.ts), when the build sets them. */
function connectSources(): string {
  const extra = [originOf(process.env.VITE_FEEDBACK_ENDPOINT), originOf(process.env.VITE_STATS_SITE)].filter((origin): origin is string => origin !== null);
  return [`'self'`, HOST_ANALYTICS_BEACON, ...SYNC_ORIGINS.connect, ...extra].join(" ");
}

/**
 * The host (deed.page) serves fixed headers, so the policy and the share
 * tags live in index.html. Dev and staging ask search engines to stay away,
 * so only production is indexed.
 */
function headTags(): Plugin {
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${HOST_ANALYTICS_SCRIPT} ${SYNC_ORIGINS.script.join(" ")}`,
    // Google sign-in for cross-device saves runs in a frame and popup on the Firebase auth domain.
    `frame-src ${SYNC_ORIGINS.frame.join(" ")}`,
    // Radix's scroll lock injects a <style> element.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connectSources()}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
  const meta = (attrs: Record<string, string>) =>
    `<meta ${Object.entries(attrs)
      .map(([key, value]) => `${key}="${value.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`)
      .join(" ")} />`;
  const tags = [
    // A meta policy only covers what comes after it, so it sits right after the charset.
    meta({ "http-equiv": "Content-Security-Policy", content: csp }),
    meta({ name: "referrer", content: "strict-origin-when-cross-origin" }),
    meta({ property: "og:type", content: "website" }),
    meta({ property: "og:site_name", content: "にゃんどく" }),
    meta({ property: "og:title", content: "にゃんどく" }),
    meta({ property: "og:description", content: DESCRIPTION }),
    meta({ property: "og:locale", content: "ja_JP" }),
    meta({ property: "og:image", content: `${SITE_URL}pwa-512.png` }),
    meta({ property: "og:image:width", content: "512" }),
    meta({ property: "og:image:height", content: "512" }),
    meta({ property: "og:image:alt", content: "にゃんどくのアイコンのハチワレねこ" }),
    meta({ name: "twitter:card", content: "summary" }),
    ...(appEnv === "production"
      ? [meta({ property: "og:url", content: SITE_URL }), `<link rel="canonical" href="${SITE_URL}" />`]
      : [meta({ name: "robots", content: "noindex, nofollow" })]),
  ];
  return {
    name: "nyandoku-head-tags",
    transformIndexHtml: {
      order: "pre",
      handler(html, context) {
        // ねこの裏口 is meant to be found from inside the game, so search engines stay out and it has no share card.
        const hidden = context.path.endsWith("/ura.html");
        // The dev server injects inline scripts for hot reload, so no policy there.
        const shown = hidden ? [...tags.slice(0, 2), meta({ name: "robots", content: "noindex, nofollow" })] : tags;
        const fill = context.server ? "" : shown.join("\n    ");
        return html.replace(/<!-- nyandoku:head[^>]*-->/, fill);
      },
    },
  };
}

export default defineConfig({
  // Bundle size is held by `npm run size` (gzip budgets, scripts/size-budget.ts); vite's own
  // 500 kB (unzipped) warning printed on every build and e2e run without saying anything new.
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      // にゃんどく itself, and ねこの裏口 (30 other logic puzzles) as a page of its own.
      input: { index: fileURLToPath(new URL("./index.html", import.meta.url)), ura: fileURLToPath(new URL("./ura.html", import.meta.url)) },
      output: {
        // Its files sit apart, so the Service Worker and the size budget can tell them from the app's.
        entryFileNames: (chunk) => (chunk.name === "ura" ? "assets/ura/[name]-[hash].js" : "assets/[name]-[hash].js"),
        chunkFileNames: (chunk) => (chunk.facadeModuleId?.includes("/src/ura/") ? "assets/ura/[name]-[hash].js" : "assets/[name]-[hash].js"),
        assetFileNames: (asset) => (asset.names.includes("ura.css") ? "assets/ura/[name]-[hash][extname]" : "assets/[name]-[hash][extname]"),
      },
    },
  },
  define: { "import.meta.env.VITE_COMMIT": JSON.stringify(commit) },
  resolve: { alias: { "@nyandoku/level-sample": levelSample, "@nyandoku/accessory-sheet": accessorySheet } },
  plugins: [
    headTags(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.png", "pwa-192.png", "pwa-512.png", "pwa-maskable-512.png"],
      manifest: {
        name: envLabel ? `にゃんどく ${envLabel}` : "にゃんどく",
        short_name: envLabel ? `にゃん${envLabel}` : "にゃんどく",
        id: appEnv === "production" ? "/" : `/?source=${appEnv}`,
        description: "行・列・色エリアにねこを1匹ずつ。斜めにもふれないロジックパズル。",
        lang: "ja",
        dir: "ltr",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#f7f2ef",
        theme_color: "#f7f2ef",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        cacheId: `nyandoku-${appEnv}`,
        globPatterns: ["**/*.{js,css,html,svg,png,webp,woff2,webmanifest}"],
        // Page loads go to the network first, so a reload always picks up the latest
        // deploy. The precached index.html only answers when the network fails
        // (offline play). Precache-first HTML kept users on an old version
        // until the new service worker had installed in the background.
        // ねこの裏口 is not downloaded ahead for everyone: what a visitor opened is kept (below).
        globIgnores: ["ura.html", "assets/ura/**"],
        navigateFallback: null,
        directoryIndex: null,
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname === "/ura.html",
            handler: "NetworkFirst",
            options: { cacheName: `nyandoku-${appEnv}-ura-page` },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/assets/ura/"),
            handler: "CacheFirst",
            options: { cacheName: `nyandoku-${appEnv}-ura`, expiration: { maxEntries: 80 } },
          },
          {
            urlPattern: ({ request }) => request.mode === "navigate",
            handler: "NetworkOnly",
            options: {
              precacheFallback: { fallbackURL: "/index.html" },
            },
          },
        ],
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  server: { host: "127.0.0.1", port: 4317 },
  preview: { host: "127.0.0.1", port: 4317 },
});
