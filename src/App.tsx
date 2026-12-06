import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ACCESSORY_SHEET, AccessoryDebug } from "@nyandoku/accessory-sheet";
import { AvatarProvider } from "./components/AvatarContext.tsx";
import { EnvBadge } from "./components/EnvBadge.tsx";
import { GameScreen } from "./components/GameScreen.tsx";
import { RuleGuide } from "./components/RuleGuide.tsx";
import { unseenNotes, WhatsNew } from "./components/WhatsNew.tsx";
import { LEGACY_SAVE_KEY, NOTES_KEY, RULES_KEY, STORAGE_KEY, TECHNIQUES_KEY } from "./env.ts";
import { flushOutbox } from "./feedback/flush.ts";
import { CATALOG, loadPack, metasFor } from "./game/catalog.ts";
import type { Puzzle } from "./game/types.ts";
import { newTechniques, parseSeen } from "./game/technique-intro.ts";
import { TechniqueIntro } from "./components/TechniqueIntro.tsx";
import { readItem, writeItem } from "./local-store.ts";
import { askPersist, readMirror } from "./persist.ts";
import { ensureLegacyPacks, loadSave, recordClear, replaceSave, updateSave, type SaveFile, type Settings } from "./storage.ts";

// The ?demo= pages are for checking effects on staging; players never open
// them, so they stay out of the first download.
const ClearDemo = lazy(() => import("./components/ClearDemo.tsx").then((module) => ({ default: module.ClearDemo })));
const FaceDemo = lazy(() => import("./components/FaceDemo.tsx").then((module) => ({ default: module.FaceDemo })));
const ConflictDemo = lazy(() => import("./components/ConflictDemo.tsx").then((module) => ({ default: module.ConflictDemo })));

type Demo = "clear" | "faces" | "conflict" | null;

function demoFromLocation(): Demo {
  const value = new URLSearchParams(window.location.search).get("demo");
  if (value === "clear" || value === "faces" || value === "conflict") return value;
  return null;
}

export default function App() {
  const [save, setSave] = useState<SaveFile>(() => loadSave());
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [resumed, setResumed] = useState(() => Boolean(loadSave().lastPuzzleId));
  const [rulesOpen, setRulesOpen] = useState(() => demoFromLocation() === null && readItem(RULES_KEY) !== "1");
  const [demo, setDemo] = useState<Demo>(demoFromLocation);
  const [notesOpen, setNotesOpen] = useState(false);
  const [techniquesSeen, setTechniquesSeen] = useState(() => parseSeen(readItem(TECHNIQUES_KEY)));
  const [hash, setHash] = useState(() => window.location.hash);

  useEffect(() => {
    const onHash = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    let cancel = false;
    const file = loadSave();
    const meta = (file.lastPuzzleId && CATALOG.find((item) => item.id === file.lastPuzzleId)) || metasFor("normal")[0];
    void loadPack(meta?.difficulty ?? "normal").then((pack) => {
      if (cancel) return;
      setPuzzle(pack.find((item) => item.id === meta?.id) ?? pack[0] ?? null);
    });
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (demo || rulesOpen) return;
    if (unseenNotes(readItem(NOTES_KEY)).length > 0) setNotesOpen(true);
  }, [demo, rulesOpen]);

  useEffect(() => {
    askPersist();
    let cancel = false;
    void readMirror().then(async (json) => {
      if (cancel || !json) return;
      if (readItem(STORAGE_KEY) || readItem(LEGACY_SAVE_KEY)) return;
      await ensureLegacyPacks(json);
      if (cancel) return;
      writeItem(STORAGE_KEY, json);
      setSave(loadSave());
    });
    void flushOutbox();
    const online = () => void flushOutbox();
    window.addEventListener("online", online);
    return () => {
      cancel = true;
      window.removeEventListener("online", online);
    };
  }, []);

  function patchSettings(patch: Partial<Settings>) {
    setSave(
      updateSave((file) => {
        file.settings = { ...file.settings, ...patch };
      }),
    );
  }

  function leaveDemo() {
    const url = new URL(window.location.href);
    url.searchParams.delete("demo");
    window.history.pushState({}, "", url);
    setDemo(null);
  }

  const notes = unseenNotes(readItem(NOTES_KEY));
  const lessons = useMemo(() => (puzzle ? newTechniques(puzzle, techniquesSeen) : []), [puzzle, techniquesSeen]);
  const showLessons = !demo && !rulesOpen && !(notesOpen && notes.length > 0) && lessons.length > 0;

  if (ACCESSORY_SHEET && hash === "#/debug/accessories") return <AccessoryDebug />;

  return (
    <AvatarProvider look={{ avatar: save.avatars.selected, equipped: save.accessories.equipped }}>
      <EnvBadge />
      {demo ? (
        <Suspense fallback={null}>
          {demo === "clear" ? (
            <ClearDemo settings={save.settings} onSettings={patchSettings} onExit={leaveDemo} />
          ) : demo === "faces" ? (
            <FaceDemo onExit={leaveDemo} />
          ) : (
            <ConflictDemo onExit={leaveDemo} />
          )}
        </Suspense>
      ) : !puzzle ? (
        <main className="px-6 py-16 text-center text-sm font-bold text-[#7a635c]">問題を読み込んでいます。</main>
      ) : (
        <GameScreen
          key={puzzle.id}
          puzzle={puzzle}
          save={save}
          resumed={resumed}
          onPlay={(next) => {
            setResumed(false);
            setSave(loadSave());
            setPuzzle(next);
          }}
          onClear={(elapsedMs, hintsUsed, mistakes) => {
            updateSave((file) => {
              recordClear(file, puzzle.id, elapsedMs, hintsUsed, mistakes);
            });
            setSave(loadSave());
          }}
          onImport={async (raw) => {
            await ensureLegacyPacks(raw);
            const result = replaceSave(raw);
            setSave(result.save);
            return result.error;
          }}
          onRated={() => setSave(loadSave())}
          onRules={() => setRulesOpen(true)}
          onSettings={patchSettings}
        />
      )}
      {demo ? null : (
        <RuleGuide
          open={rulesOpen}
          onClose={() => {
            writeItem(RULES_KEY, "1");
            setRulesOpen(false);
          }}
        />
      )}
      {notesOpen && notes.length > 0 ? <WhatsNew notes={notes} onClose={() => setNotesOpen(false)} /> : null}
      {showLessons ? (
        <TechniqueIntro
          key={lessons.join(",")}
          techniques={lessons}
          onClose={() => {
            const next = [...new Set([...techniquesSeen, ...lessons])];
            writeItem(TECHNIQUES_KEY, JSON.stringify(next));
            setTechniquesSeen(next);
          }}
        />
      ) : null}
    </AvatarProvider>
  );
}
