import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { installChunkRecovery } from "./chunk-recovery.ts";
import { listenForInstallPrompt } from "./install.ts";
import { CrashScreen } from "./components/CrashScreen.tsx";
import { LEGACY_SAVE_KEY, STORAGE_KEY } from "./env.ts";
import { readItem } from "./local-store.ts";
import { registerServiceWorker } from "./pwa.ts";
import { ensureLegacyPacks } from "./storage.ts";
import { chapterOf } from "./game/catalog.ts";
import { seedHistory } from "./nav.ts";

installChunkRecovery();
listenForInstallPrompt();
registerServiceWorker();
seedHistory(chapterOf);


function render() {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <CrashScreen>
        <App />
      </CrashScreen>
    </StrictMode>,
  );
}

// Only saves from before the current puzzle pack need the old catalogs;
// everyone else renders without waiting for them.
void ensureLegacyPacks(readItem(STORAGE_KEY) ?? readItem(LEGACY_SAVE_KEY)).then(render, render);
