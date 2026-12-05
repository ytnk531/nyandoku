import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vite";

const appEnv = process.env.VITE_NYANDOKU_ENV === "development" || process.env.VITE_NYANDOKU_ENV === "staging" ? process.env.VITE_NYANDOKU_ENV : "production";
const envLabel = appEnv === "development" ? "DEV" : appEnv === "staging" ? "STG" : "";
const unlockAll = process.env.VITE_UNLOCK_ALL === "1";
const levelSample = fileURLToPath(new URL(unlockAll ? "./src/level-sample/enabled.tsx" : "./src/level-sample/disabled.tsx", import.meta.url));
const accessorySheet = fileURLToPath(new URL(appEnv === "production" ? "./src/debug/sheet-disabled.tsx" : "./src/debug/sheet-enabled.tsx", import.meta.url));

export default defineConfig({
  resolve: { alias: { "@nyandoku/level-sample": levelSample, "@nyandoku/accessory-sheet": accessorySheet } },
  plugins: [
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
        background_color: "#fffaf8",
        theme_color: "#fffaf8",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        cacheId: `nyandoku-${appEnv}`,
        globPatterns: ["**/*.{js,css,html,svg,png,webp,woff2,webmanifest}"],
        navigateFallback: "/index.html",
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  server: { host: "127.0.0.1", port: 4317 },
  preview: { host: "127.0.0.1", port: 4317 },
});
