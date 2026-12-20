import { lazy, Suspense, useEffect, useState } from "react";
import { useScreenFocus } from "./screen-focus.ts";
import { ACCESSORY_SHEET, AccessoryDebug } from "@nyandoku/accessory-sheet";
import { AvatarProvider } from "./components/AvatarContext.tsx";
import { EnvBadge } from "./components/EnvBadge.tsx";
import { CatRoom } from "./components/CatRoom.tsx";
import { HomeScreen } from "./components/HomeScreen.tsx";
import { LevelsScreen } from "./components/LevelsScreen.tsx";
import { SettingsDialog } from "./components/SettingsDialog.tsx";
import { onSyncedLocally, startAutoSync } from "./sync/sync.ts";
import { startRankingPublish } from "./ranking/ranking.ts";
import { claimHonors, giftSeen, pendingGift } from "./ranking/honors.ts";
import { GiftNotice } from "./components/GiftNotice.tsx";
import type { Honor } from "./game/honors.ts";
import { accessoryById } from "./game/accessories.ts";
import { RuleGuide } from "./components/RuleGuide.tsx";
import { TechniquesScreen } from "./components/TechniquesScreen.tsx";
import { RankingScreen } from "./components/RankingScreen.tsx";
import { RandomScreen } from "./components/RandomScreen.tsx";
import { isRandomId, loadRandomPool, parseRandomId, randomPuzzle, RANDOM_TIERS, RANDOM_POINTS, effectiveDay, randomLeft, type RandomTier } from "./game/random-pool.ts";
import { CHAPTER_LABEL } from "./game/chapters.ts";
import { WhatsNew } from "./components/WhatsNew.tsx";
import { RELEASE_NOTES, latestUnseen, noteToInterrupt, type ReleaseNote } from "./release/notes.ts";
import { LEGACY_SAVE_KEY, NOTES_KEY, RULES_KEY, STORAGE_KEY, TECHNIQUES_KEY } from "./env.ts";
import { flushOutbox } from "./feedback/flush.ts";
import { chapterOf, loadPuzzle } from "./game/catalog.ts";
import type { Puzzle } from "./game/types.ts";
import { newTechniques, parseSeen } from "./game/technique-intro.ts";
import { StatsConsent } from "./components/StatsConsent.tsx";
import { countOpen, shouldAsk } from "./stats.ts";
import { readItem, writeItem } from "./local-store.ts";
import { askPersist, readMirror } from "./persist.ts";
import { screenTitle } from "./screen-title.ts";
import { goBackTo, HOME, navigate, parentOf, routeHash, useRoute, type Route } from "./nav.ts";
import { canOpen, chapterStanding, dailySourceId, metaById, shop } from "./progress.ts";
import { dailyPoints, dailyPuzzle, dayKey, isDailyId, streak } from "./game/daily.ts";
import { drawRandomBoard, recordRandomClear } from "./storage.ts";
import { buyAccessory, buyAvatar, clearedPuzzleIds, ensureLegacyPacks, loadSave, mergeIntoSave, openDaily, recordChapterClear, recordClear, recordDailyClear, replaceSave, rescueDone, undoImport, canUndoImport, lastImportBackup, saveNeedsRescue, selectAvatar, toggleAccessory, updateSave, type SaveFile, type Settings } from "./storage.ts";

// The play screen (and the solver behind its hints) is its own chunk, so home and the level list
// start sooner. It is fetched as soon as the first screen is up (prefetchPlay), and the service
// worker keeps it for offline play.
const loadGameScreen = () => import("./components/GameScreen.tsx");
const GameScreen = lazy(() => loadGameScreen().then((module) => ({ default: module.GameScreen })));
// Opened straight on a level (a reload, a shared link): start fetching the play screen now,
// alongside the first render, rather than after it.
if (typeof window !== "undefined" && /^#\/(play|daily|random\/)/.test(window.location.hash)) void loadGameScreen().catch(() => undefined);
function prefetchPlay() {
  const start = () => void loadGameScreen().catch(() => undefined);
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(start, { timeout: 2000 });
  else setTimeout(start, 500);
}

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
  const { route, back } = useRoute();
  const routeKey = routeHash(route);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(() => demoFromLocation() === null && readItem(RULES_KEY) !== "1");
  const [demo, setDemo] = useState<Demo>(demoFromLocation);
  // The note on screen: an important one opens by itself, small ones only from home's お知らせ line.
  const [openNote, setOpenNote] = useState<ReleaseNote | null>(null);
  // A gift given to this player (src/ranking/honors.ts), shown once until closed.
  const [gift, setGift] = useState<Honor | null>(pendingGift);
  const [techniquesSeen, setTechniquesSeen] = useState(() => parseSeen(readItem(TECHNIQUES_KEY)));
  const [hash, setHash] = useState(() => window.location.hash);
  // ランダム: boards in each tier of the pool, once its chunk is in.
  const [poolSizes, setPoolSizes] = useState<Record<RandomTier, number> | null>(null);

  // A home-screen app comes back from the background without reloading. When the date has
  // changed meanwhile, render again so home shows the new day's 1問 and streak.
  const [today, setToday] = useState(() => dayKey(new Date()));
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "hidden") return;
      setToday(dayKey(new Date()));
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    const timer = window.setInterval(check, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.clearInterval(timer);
    };
  }, []);

  // Devices signed in for cross-device saves sync on open, after play, and when put away.
  useEffect(() => {
    startAutoSync();
    startRankingPublish();
    void claimHonors().then((given) => {
      if (!given) return;
      setSave(loadSave());
      setGift(given);
    });
    return onSyncedLocally(() => setSave(loadSave()));
  }, []);

  useEffect(() => {
    const onHash = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Every screen change re-reads the save (the play screen writes its board straight to
  // storage) and opens the puzzle a play address names, once the save allows it.
  useEffect(() => {
    setSave(loadSave());
    window.scrollTo(0, 0);
    if (route.name === "daily") {
      const day = dayKey(new Date());
      const sourceId = dailySourceId(loadSave(), day);
      const meta = sourceId ? metaById(sourceId) : undefined;
      if (!meta) {
        goBackTo(HOME);
        return;
      }
      updateSave((file) => {
        openDaily(file, day, meta.id);
      });
      let cancel = false;
      setLoadFailed(false);
      loadPuzzle(meta).then(
        (source) => {
          if (!cancel) setPuzzle(source ? dailyPuzzle(day, source) : null);
        },
        () => {
          if (!cancel) setLoadFailed(true);
        },
      );
      return () => {
        cancel = true;
      };
    }
    if (route.name === "random") {
      let cancel = false;
      setLoadFailed(false);
      loadRandomPool().then(
        (pool) => {
          if (!cancel) setPoolSizes(Object.fromEntries(RANDOM_TIERS.map((tier) => [tier, pool[tier]?.length ?? 0])) as Record<RandomTier, number>);
        },
        () => {
          if (!cancel) setLoadFailed(true);
        },
      );
      return () => {
        cancel = true;
      };
    }
    if (route.name === "randomPlay") {
      const id = route.id;
      // Only boards this save drew can be opened: a typed address does not get around the 10 a day.
      if (!loadSave().random[id] || !parseRandomId(id)) {
        goBackTo({ name: "random" });
        return;
      }
      let cancel = false;
      setLoadFailed(false);
      loadRandomPool().then(
        (pool) => {
          // A board drawn on a device with a newer pool: its board was kept in the save.
          const made = randomPuzzle(parseRandomId(id)!, pool) ?? loadSave().games[id]?.custom ?? null;
          if (!cancel) setPuzzle(made);
          if (!cancel && !made) goBackTo({ name: "random" });
        },
        () => {
          if (!cancel) setLoadFailed(true);
        },
      );
      return () => {
        cancel = true;
      };
    }
    if (route.name !== "play") return;
    const meta = metaById(route.id);
    if (!meta) {
      goBackTo(HOME);
      return;
    }
    if (!canOpen(loadSave(), meta)) {
      goBackTo({ name: "levels", chapter: meta.chapter });
      return;
    }
    let cancel = false;
    setLoadFailed(false);
    loadPuzzle(meta).then(
      (source) => {
        if (!cancel) setPuzzle(source ?? null);
      },
      () => {
        if (!cancel) setLoadFailed(true);
      },
    );
    return () => {
      cancel = true;
    };
    // routeKey stands for route: the object is new on every history event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  useEffect(() => {
    if (demo || rulesOpen) return;
    const important = noteToInterrupt(readItem(NOTES_KEY));
    if (important) setOpenNote(important);
  }, [demo, rulesOpen]);

  // Opt-in anonymous counts: once a day, the app was opened (src/stats.ts).
  useEffect(() => {
    countOpen(save.createdAt);
    // Once per page load is enough; countOpen itself keeps it to once a day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [statsAnswered, setStatsAnswered] = useState(false);

  useScreenFocus(routeKey);
  // Ask to keep the data once there is something to keep (src/persist.ts).
  const hasClears = Object.keys(save.progress.cleared).length > 0;
  useEffect(() => {
    if (hasClears) void askPersist();
  }, [hasClears]);
  useEffect(() => prefetchPlay(), []);

  useEffect(() => {
    document.title = screenTitle(route, (id) => metaById(id)?.step);
    // routeKey stands for route.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  // Clears, points and cats bought in another tab show up here too.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) setSave(loadSave());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    let cancel = false;
    void readMirror().then(async (json) => {
      if (cancel) return;
      // The mirror comes back when storage lost the save, or when the stored save was broken
      // and replaced with a fresh one (the broken text is parked under a -corrupt- key).
      const rescue = saveNeedsRescue();
      if (!json || (!rescue && (readItem(STORAGE_KEY) || readItem(LEGACY_SAVE_KEY)))) {
        rescueDone();
        return;
      }
      await ensureLegacyPacks(json);
      if (cancel) return;
      writeItem(STORAGE_KEY, json);
      rescueDone();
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
    window.history.replaceState(window.history.state, "", url);
    setDemo(null);
  }

  const playing = (route.name === "play" && puzzle?.id === route.id) || (route.name === "daily" && puzzle && isDailyId(puzzle.id)) || (route.name === "randomPlay" && puzzle?.id === route.id) ? puzzle : null;
  const newNote = demo ? null : latestUnseen(readItem(NOTES_KEY));
  // A technique counts as met (手筋集) once a puzzle that needs it is opened. It is not
  // introduced on the spot: naming the technique before the puzzle gives the find away.
  useEffect(() => {
    if (!playing) return;
    const met = newTechniques(playing, techniquesSeen);
    if (met.length === 0) return;
    const next = [...new Set([...techniquesSeen, ...met])];
    writeItem(TECHNIQUES_KEY, JSON.stringify(next));
    setTechniquesSeen(next);
  }, [playing, techniquesSeen]);
  const askStats =
    !demo && !statsAnswered && route.name === "home" && !rulesOpen && !openNote && !gift && !settingsOpen && !roomOpen && shouldAsk(clearedPuzzleIds(save).size);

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
      ) : route.name === "home" ? (
        <HomeScreen
          save={save}
          onContinue={(id) => navigate({ name: "play", id })}
          onDaily={() => navigate({ name: "daily" })}
          onRandom={() => navigate({ name: "random" })}
          onChapter={(chapter) => navigate({ name: "levels", chapter })}
          onRoom={() => setRoomOpen(true)}
          onRules={() => setRulesOpen(true)}
          onTechniques={() => navigate({ name: "techniques" })}
          onRanking={() => navigate({ name: "ranking" })}
          onSettings={() => setSettingsOpen(true)}
          newNote={newNote}
          onNote={setOpenNote}
        />
      ) : route.name === "techniques" ? (
        <TechniquesScreen seen={techniquesSeen} onBack={() => goBackTo(HOME)} />
      ) : route.name === "ranking" ? (
        <RankingScreen onBack={() => goBackTo(HOME)} />
      ) : route.name === "random" && !loadFailed ? (
        <RandomScreen
          save={save}
          today={today}
          pool={poolSizes}
          onBack={() => goBackTo(HOME)}
          onDraw={(tier) => {
            let id: string | null = null;
            setSave(
              updateSave((file) => {
                id = drawRandomBoard(file, tier, poolSizes?.[tier] ?? 0);
              }),
            );
            if (id) navigate({ name: "randomPlay", id });
          }}
          onOpen={(id) => navigate({ name: "randomPlay", id })}
        />
      ) : route.name === "levels" ? (
        <LevelsScreen
          key={route.chapter}
          chapter={route.chapter}
          save={save}
          onBack={() => goBackTo(HOME)}
          onChapter={(chapter) => navigate({ name: "levels", chapter })}
          onPick={(id) => navigate({ name: "play", id })}
          onRated={() => setSave(loadSave())}
        />
      ) : !playing && loadFailed ? (
        <main data-testid="load-failed" className="mx-auto flex max-w-sm flex-col items-center gap-4 px-6 py-16 text-center">
          <div role="alert" className="flex flex-col gap-4">
            <h1 className="text-base font-black text-[#3d302c]">問題を読み込めませんでした</h1>
            <p className="text-sm leading-6 font-bold text-[#7a635c]">電波の届くところで読み込み直してください。クリアの記録と途中の盤面は端末に残っています。</p>
          </div>
          <button type="button" className="h-11 rounded-full bg-[#3d302c] px-6 text-sm font-black text-white" onClick={() => window.location.reload()}>
            読み込み直す
          </button>
          <button type="button" className="text-sm font-black text-[#8d5e4a] underline" onClick={() => goBackTo(HOME)}>
            ホームへ
          </button>
        </main>
      ) : !playing ? (
        <main aria-busy="true" className="px-6 py-16 text-center text-sm font-bold text-[#7a635c]">
          <h1>問題を読み込んでいます。</h1>
        </main>
      ) : isRandomId(playing.id) && route.name === "randomPlay" ? (
        <RandomRoute puzzle={playing} today={today} save={save} setSave={setSave} onOpenSettings={() => setSettingsOpen(true)} />
      ) : isDailyId(playing.id) ? (
        <DailyRoute puzzle={playing} save={save} setSave={setSave} onOpenSettings={() => setSettingsOpen(true)} />
      ) : (
        <PlayRoute puzzle={playing} back={back} save={save} setSave={setSave} onOpenSettings={() => setSettingsOpen(true)} />
      )}
      {roomOpen ? (
        <CatRoom
          save={save}
          onClose={() => setRoomOpen(false)}
          onBuyCat={(id) => shop((file) => buyAvatar(file, id), () => setSave(loadSave()))}
          onSelectCat={(id) => {
            shop((file) => selectAvatar(file, id), () => setSave(loadSave()));
          }}
          onBuyItem={(id) => shop((file) => buyAccessory(file, id), () => setSave(loadSave()))}
          onToggleItem={(id) => {
            shop((file) => toggleAccessory(file, id), () => setSave(loadSave()));
          }}
        />
      ) : null}
      {settingsOpen ? (
        <SettingsDialog
          save={save}
          onSettings={patchSettings}
          onImport={async (raw) => {
            await ensureLegacyPacks(raw);
            const result = replaceSave(raw);
            setSave(result.save);
            return result.error;
          }}
          onMergeImport={async (raw) => {
            await ensureLegacyPacks(raw);
            const result = mergeIntoSave(raw);
            setSave(result.save);
            return result.error;
          }}
          onUndoImport={async () => {
            await ensureLegacyPacks(lastImportBackup() ?? "");
            const result = undoImport();
            setSave(result.save);
            return result.error;
          }}
          canUndoImport={canUndoImport}
          onRules={() => {
            setSettingsOpen(false);
            setRulesOpen(true);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
      {demo ? null : (
        <RuleGuide
          open={rulesOpen}
          onClose={() => {
            // A first-time player has nothing to compare with: the notes so far are about
            // versions they never played, so count them as read (later ones still show).
            if (readItem(RULES_KEY) !== "1" && readItem(NOTES_KEY) === null && Object.keys(save.progress.cleared).length === 0) {
              const latest = RELEASE_NOTES.at(-1);
              if (latest) writeItem(NOTES_KEY, latest.id);
            }
            writeItem(RULES_KEY, "1");
            setRulesOpen(false);
          }}
        />
      )}
      {openNote ? <WhatsNew note={openNote} onClose={() => setOpenNote(null)} /> : null}
      {gift && !openNote && !rulesOpen && !demo ? (
        <GiftNotice
          honor={gift}
          onWear={() => {
            shop(
              (file) => {
                const item = accessoryById(gift.accessory);
                if (!item || file.accessories.equipped[item.slot] === item.id) return false;
                return toggleAccessory(file, item.id);
              },
              () => setSave(loadSave()),
            );
            giftSeen();
            setGift(null);
          }}
          onClose={() => {
            giftSeen();
            setGift(null);
          }}
        />
      ) : null}
      {askStats ? (
        <StatsConsent
          onDone={(yes) => {
            setStatsAnswered(true);
            if (yes) countOpen(save.createdAt);
          }}
        />
      ) : null}
    </AvatarProvider>
  );
}

/** The play screen, with its back button pointed at the screen the player came from. */
function PlayRoute({ puzzle, back, save, setSave, onOpenSettings }: { puzzle: Puzzle; back: Route | null; save: SaveFile; setSave: (save: SaveFile) => void; onOpenSettings: () => void }) {
  const levels: Route = { name: "levels", chapter: chapterOf(puzzle.id) ?? "intro" };
  // Came from a level list: its own chapter's list (次のレベル may have crossed into the next chapter).
  const target = back?.name === "levels" ? levels : (back ?? parentOf({ name: "play", id: puzzle.id }, chapterOf) ?? levels);
  return (
    <Suspense fallback={null}>
      <GameScreen
        key={puzzle.id}
        puzzle={puzzle}
        save={save}
        backLabel={target.name === "home" ? "ホーム" : "レベル一覧"}
        onBack={() => goBackTo(target)}
        onLevels={() => goBackTo(levels)}
        onNext={(id) => navigate({ name: "play", id })}
        onDaily={() => navigate({ name: "daily" }, { from: HOME })}
        onClear={(elapsedMs, hintsUsed, mistakes) => {
          updateSave((file) => {
            recordClear(file, puzzle.id, elapsedMs, hintsUsed, mistakes);
            const standing = chapterStanding(file, puzzle.id);
            if (standing?.left === 0) recordChapterClear(file, standing.chapter);
          });
          setSave(loadSave());
        }}
        onRated={() => setSave(loadSave())}
        onOpenSettings={onOpenSettings}
      />
    </Suspense>
  );
}

/** 今日の1問: no next level, no ladder clear; the clear counts for the day and its streak. */
function DailyRoute({ puzzle, save, setSave, onOpenSettings }: { puzzle: Puzzle; save: SaveFile; setSave: (save: SaveFile) => void; onOpenSettings: () => void }) {
  const day = puzzle.id.slice("daily-".length);
  const done = Boolean(save.daily[day]?.clearedAt);
  const days = streak(save.daily, day);
  return (
    <Suspense fallback={null}>
      <GameScreen
        key={puzzle.id}
        puzzle={puzzle}
        save={save}
        daily={{ points: done ? 0 : dailyPoints(days + 1), streak: done ? days : days + 1 }}
        backLabel="ホーム"
        onBack={() => goBackTo(HOME)}
        onLevels={() => goBackTo(HOME)}
        onNext={() => goBackTo(HOME)}
        onClear={(elapsedMs, _hintsUsed, mistakes) => {
          updateSave((file) => {
            recordDailyClear(file, day, elapsedMs, mistakes);
          });
          setSave(loadSave());
        }}
        onRated={() => setSave(loadSave())}
        onOpenSettings={onOpenSettings}
      />
    </Suspense>
  );
}

/** ランダム: no ladder; the clear pays once, and 次の問題 draws the next board of the same tier while today has any left. */
function RandomRoute({ puzzle, today, save, setSave, onOpenSettings }: { puzzle: Puzzle; today: string; save: SaveFile; setSave: (save: SaveFile) => void; onOpenSettings: () => void }) {
  const draw = parseRandomId(puzzle.id)!;
  const done = Boolean(save.random[puzzle.id]?.clearedAt);
  const list: Route = { name: "random" };
  const [poolSize, setPoolSize] = useState(0);
  useEffect(() => {
    void loadRandomPool().then((pool) => setPoolSize(pool[draw.tier]?.length ?? 0), () => undefined);
  }, [draw.tier]);
  const more = poolSize > 0 && randomLeft(save.random, effectiveDay(save.random, today)) > 0;
  return (
    <Suspense fallback={null}>
      <GameScreen
        key={puzzle.id}
        puzzle={puzzle}
        save={save}
        random={{ points: done ? 0 : RANDOM_POINTS[draw.tier], label: CHAPTER_LABEL[draw.tier], more }}
        backLabel="ランダム"
        onBack={() => goBackTo(list)}
        onLevels={() => goBackTo(list)}
        onNext={() => {
          let id: string | null = null;
          setSave(
            updateSave((file) => {
              id = drawRandomBoard(file, draw.tier, poolSize);
            }),
          );
          if (id) navigate({ name: "randomPlay", id });
          else goBackTo(list);
        }}
        onClear={(elapsedMs, _hintsUsed, mistakes) => {
          updateSave((file) => {
            recordRandomClear(file, puzzle.id, elapsedMs, mistakes);
          });
          setSave(loadSave());
        }}
        onRated={() => setSave(loadSave())}
        onOpenSettings={onOpenSettings}
      />
    </Suspense>
  );
}
