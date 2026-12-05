import { CircleHelp, LayoutGrid, Lightbulb, Lock, RotateCcw, Undo2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { loadPack, metasFor, openLevelCount, puzzleById } from "../game/catalog.ts";
import { awardFor } from "../game/points.ts";
import { celebrationMarks, cheerOrder } from "../game/celebrate.ts";
import { primeCheerAudio } from "../game/cheer-audio.ts";
import { nextGuidance } from "../game/deduce.ts";
import { cellIndexFromPoint } from "../game/hit.ts";
import { conflictStatus, evaluateBoard, formatTime, placedCats } from "../game/rules.ts";
import { DIFFICULTY_LABEL, type CellUser, type Difficulty, type Puzzle } from "../game/types.ts";
import { UNLOCK_ALL } from "../env.ts";
import { LevelSampler, SAMPLE_LEVELS } from "@nyandoku/level-sample";
import { flushOutbox } from "../feedback/flush.ts";
import { buyAccessory, buyAvatar, clearedPuzzleIds, freshUser, isCleared, ratingFor, recordFor, recordRating, selectAvatar, stablePuzzleId, toggleAccessory, updateSave, type Change, type RatingValue, type SaveFile, type Settings } from "../storage.ts";
import { Board } from "./Board.tsx";
import { CatFace, PawPrint } from "./CatFace.tsx";
import { CatRoom } from "./CatRoom.tsx";
import { ClearCelebration } from "./ClearCelebration.tsx";
import { RatingBar } from "./RatingBar.tsx";
import { SaveTools } from "./SaveTools.tsx";
import { useCatLife } from "./useCatLife.ts";
import { useCelebration } from "./useCelebration.ts";
import { useReducedMotion } from "./useReducedMotion.ts";

type GameScreenProps = {
  puzzle: Puzzle;
  save: SaveFile;
  resumed: boolean;
  onPlay: (puzzle: Puzzle) => void;
  onClear: (elapsedMs: number, hintsUsed: number, mistakes: number) => void;
  onImport: (raw: string) => string | null;
  onRated: () => void;
  onRules: () => void;
  onSettings: (patch: Partial<Settings>) => void;
};

type Drag = {
  pointerId: number;
  origin: number;
  /** Cells the finger has crossed. Empty when the press cannot start a paint. */
  path: number[];
  paintable: boolean;
};

export function GameScreen({ puzzle, save, resumed, onPlay, onClear, onRules, onSettings, onImport, onRated }: GameScreenProps) {
  const initial = recordFor(save, puzzle);
  const [user, setUser] = useState<CellUser[]>(initial.user);
  const [history, setHistory] = useState<Change[][]>(initial.history);
  const [elapsedMs, setElapsedMs] = useState(initial.elapsedMs);
  const [runningSince, setRunningSince] = useState<number | null>(() => (initial.timerActive ? Date.now() : null));
  const [now, setNow] = useState(() => Date.now());
  const [hintsUsed, setHintsUsed] = useState(initial.hintsUsed);
  const [mistakes, setMistakes] = useState(initial.mistakes ?? 0);
  const [hintIndex, setHintIndex] = useState<number | null>(null);
  const [preview, setPreview] = useState<ReadonlySet<number>>(() => new Set());
  const [levelsOpen, setLevelsOpen] = useState(false);
  const [lockNote, setLockNote] = useState<string | null>(null);
  const [status, setStatus] = useState(() => openingStatus(puzzle, resumed, initial.history.length > 0 || initial.user.some((cell) => cell !== "empty")));
  const [wasCleared] = useState(() => isCleared(save, puzzle.id));
  const [cheerFor, setCheerFor] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [bannerOpen, setBannerOpen] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(0);
  const drag = useRef<Drag | null>(null);
  const userRef = useRef(user);
  const won = useRef(false);

  const reduced = useReducedMotion();
  const seenUnsolved = useRef(false);
  const shown = elapsedMs + (runningSince ? Math.max(0, now - runningSince) : 0);
  const cats = placedCats(puzzle, user);
  const report = evaluateBoard(puzzle, cats);
  const conflictSet = new Set(report.conflictCells);
  const live = useRef({ user, history, elapsedMs, runningSince, hintsUsed, mistakes });
  const levels = metasFor(puzzle.difficulty);
  if (!report.solved) seenUnsolved.current = true;
  if (!report.solved) {
    if (cheerFor !== null) setCheerFor(null);
  } else if (seenUnsolved.current && cheerFor !== puzzle.id && cheerFor !== `done:${puzzle.id}`) {
    setCheerFor(puzzle.id);
  }
  const playing = cheerFor === puzzle.id;
  const solvedLatch = useRef(false);
  if (!report.solved) solvedLatch.current = false;
  else if (!solvedLatch.current) {
    solvedLatch.current = true;
    if (!bannerOpen) setBannerOpen(true);
  }

  useLayoutEffect(() => {
    const node = dockRef.current;
    if (!node) {
      setDockHeight(0);
      return;
    }
    const measure = () => {
      const height = Math.ceil(node.getBoundingClientRect().height);
      setDockHeight((current) => (current === height ? current : height));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  });
  const life = useCatLife({
    size: puzzle.size,
    given: puzzle.givens,
    awake: cats.filter((index) => !puzzle.givens.includes(index)),
    reduced,
  });
  const marks = celebrationMarks(Math.max(cats.length, 1), reduced);
  const order = cheerOrder(puzzle.size, cats, lastPlacedCat(history));
  const cheer = useCelebration({
    playing,
    count: Math.max(cats.length, 1),
    sound: save.settings.sound,
    vibrate: save.settings.vibrate,
    reduced,
    onDone: () => setCheerFor(`done:${puzzle.id}`),
  });
  const smiled = new Set(playing ? order.filter((_, index) => cheer.elapsed >= (marks.hops[index] ?? 0)) : []);
  const hopping = new Set(
    playing
      ? order.filter((_, index) => {
          const at = marks.hops[index] ?? 0;
          return cheer.elapsed >= at && cheer.elapsed < at + marks.hopMs;
        })
      : [],
  );
  const oneLeft = !report.solved && report.catCount === puzzle.size - 1;
  const moods = new Map(
    cats
      .filter((index) => !puzzle.givens.includes(index))
      .map((index) => [index, life.lookOf(index, { oneLeft, celebrate: smiled.has(index) })] as const),
  );

  useEffect(() => {
    userRef.current = user;
    live.current = { user, history, elapsedMs, runningSince, hintsUsed, mistakes };
  });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [puzzle.id]);

  useEffect(() => {
    if (!runningSince) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [runningSince]);

  useEffect(() => {
    const persist = () => writeRecord(puzzle, live.current);
    persist();
    window.addEventListener("pagehide", persist);
    return () => {
      window.removeEventListener("pagehide", persist);
      persist();
    };
  }, [puzzle, user, history, hintsUsed, elapsedMs, runningSince]);

  useEffect(() => {
    if (!runningSince) return;
    const id = window.setInterval(() => writeRecord(puzzle, live.current), 5000);
    return () => window.clearInterval(id);
  }, [puzzle, runningSince]);

  useEffect(() => {
    if (!report.solved) {
      won.current = false;
      return;
    }
    if (won.current) return;
    won.current = true;
    const frozen = fold(live.current).elapsedMs;
    setRunningSince(null);
    setElapsedMs(frozen);
    const others = metasFor(puzzle.difficulty).filter((level) => level.id !== puzzle.id && isCleared(save, level.id)).length;
    const total = metasFor(puzzle.difficulty).length;
    const floor = save.progress.unlockFloor[puzzle.difficulty] ?? 0;
    const opened = openLevelCount(total, others + 1, UNLOCK_ALL, floor) - openLevelCount(total, others, UNLOCK_ALL, floor);
    setStatus(
      !wasCleared && opened > 0
        ? `クリアしました。新たに${opened}個のレベルが解放されました。`
        : "クリアしました。準備ができたら次のレベルへ進みましょう。",
    );
    onClear(frozen, live.current.hintsUsed, live.current.mistakes);
  }, [onClear, puzzle.difficulty, puzzle.id, report.solved, save.progress.cleared, wasCleared]);

  function ensureTimer() {
    setRunningSince((current) => current ?? Date.now());
  }

  function commit(changes: Change[], message: string) {
    if (changes.length === 0) return;
    ensureTimer();
    setHintIndex(null);
    setHistory((current) => [...current, changes].slice(-200));
    setStatus(message);
  }

  function writeCells(changes: Change[]) {
    if (changes.length === 0) return;
    const next = userRef.current.slice();
    for (const change of changes) next[change.index] = change.next;
    userRef.current = next;
    setUser(next);
  }

  function cycle(index: number) {
    if (report.solved) {
      setStatus("ボードはクリア済みです。");
      return;
    }
    if (puzzle.givens.includes(index)) {
      setStatus("固定ネコは動かせません。");
      return;
    }
    const prev = userRef.current[index] ?? "empty";
    const next: CellUser = prev === "empty" ? "mark" : prev === "mark" ? "cat" : "empty";
    const change = { index, prev, next };
    writeCells([change]);
    if (next === "cat") {
      if (puzzle.solution[Math.floor(index / puzzle.size)] !== index % puzzle.size) setMistakes((count) => count + 1);
      primeCheerAudio();
      life.noticeCat(index, placedCats(puzzle, userRef.current));
    } else if (next === "mark") {
      life.noticeMarks([index]);
    } else {
      life.touch();
    }
    commit([change], actionMessage(puzzle, index, next));
  }

  function canPaint(index: number): boolean {
    if (report.solved || puzzle.givens.includes(index)) return false;
    return (userRef.current[index] ?? "empty") !== "cat";
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!boardRef.current || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (report.solved) {
      if (bannerOpen) setBannerOpen(false);
      return;
    }
    const index = cellIndexFromPoint(boardRef.current, event.clientX, event.clientY);
    if (index === null) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* The pointer may already be gone. The gesture still completes on pointerup. */
    }
    life.touch();
    const paintable = canPaint(index);
    drag.current = { pointerId: event.pointerId, origin: index, path: paintable ? [index] : [], paintable };
    setPreview(paintable ? new Set([index]) : new Set());
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId || !current.paintable || !boardRef.current) return;
    const index = cellIndexFromPoint(boardRef.current, event.clientX, event.clientY);
    if (index === null || !canPaint(index)) return;
    const found = current.path.indexOf(index);
    if (found === current.path.length - 1) return;
    current.path = found >= 0 ? current.path.slice(0, found + 1) : [...current.path, index];
    setPreview(new Set(current.path));
  }

  function finishDrag(event: ReactPointerEvent<HTMLDivElement>, commitStroke: boolean) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    setPreview(new Set());
    if (!commitStroke || !current.paintable || current.path.length <= 1) {
      if (!current.paintable && boardRef.current) {
        const index = cellIndexFromPoint(boardRef.current, event.clientX, event.clientY);
        if (index !== current.origin) return;
      }
      if (commitStroke) cycle(current.origin);
      return;
    }
    const changes: Change[] = [];
    for (const index of current.path) {
      if (puzzle.givens.includes(index)) continue;
      const prev = userRef.current[index] ?? "empty";
      if (prev !== "empty") continue;
      changes.push({ index, prev, next: "mark" });
    }
    if (changes.length === 0) {
      setStatus("そのマスにはすでに×印が付いています。");
      return;
    }
    writeCells(changes);
    life.noticeMarks(changes.map((change) => change.index));
    commit(changes, `${changes.length}マスに×印を付けました。`);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    finishDrag(event, true);
  }

  function onPointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    finishDrag(event, false);
  }

  function undo() {
    life.noticeUndo();
    setHistory((current) => {
      const last = current[current.length - 1];
      if (!last) {
        setStatus("まだ戻せる手がありません。");
        return current;
      }
      const next = userRef.current.slice();
      for (const change of [...last].reverse()) next[change.index] = change.prev;
      userRef.current = next;
      setUser(next);
      setHintIndex(null);
      setStatus("直前の手を戻しました。");
      return current.slice(0, -1);
    });
  }

  function hint() {
    if (report.solved) {
      setStatus("ボードはクリア済みです。");
      return;
    }
    const step = nextGuidance(puzzle, userRef.current);
    if (!step) {
      setStatus("正解のネコはすべて配置されています。");
      return;
    }
    setHintsUsed((count) => count + 1);
    setHintIndex(step.index);
    life.noticeHint(step.index);
    setStatus(`ヒント：${coord(puzzle, step.index)}を確認しましょう。`);
  }

  function reset() {
    const blank = freshUser(puzzle.size);
    userRef.current = blank;
    setUser(blank);
    setHistory([]);
    setElapsedMs(0);
    setRunningSince(null);
    setHintsUsed(0);
    setMistakes(0);
    setHintIndex(null);
    won.current = false;
    life.touch();
    setStatus(puzzle.givens.length > 0 ? "ボードをリセットしました。固定ネコはそのままです。" : "ボードをリセットしました。今回は固定ネコがありません。");
  }

  const clearedIds = clearedPuzzleIds(save);
  const completed = levels.filter((level) => clearedIds.has(level.id) || (report.solved && level.id === puzzle.id)).length;
  const floor = save.progress.unlockFloor[puzzle.difficulty] ?? 0;
  const openCount = openLevelCount(levels.length, completed, UNLOCK_ALL, floor);
  const doneWithout = levels.filter((level) => level.id !== puzzle.id && clearedIds.has(level.id)).length;
  const newly =
    report.solved && !wasCleared
      ? openLevelCount(levels.length, doneWithout + 1, UNLOCK_ALL, floor) - openLevelCount(levels.length, doneWithout, UNLOCK_ALL, floor)
      : 0;
  const upcoming = nextLevel(puzzle);
  const upcomingOpen = Boolean(upcoming && upcoming.level <= openCount);
  const gained = report.solved && !wasCleared ? awardFor(puzzle, hintsUsed === 0 && mistakes === 0) : 0;
  const currentRating = ratingFor(save, puzzle.id);
  const showBanner = report.solved && !playing && bannerOpen;
  const showClear = report.solved && !playing && !levelsOpen;

  return (
    <main data-testid="play-screen" className={`mx-auto flex w-full max-w-[560px] flex-col px-3 pt-[max(0.75rem,env(safe-area-inset-top))] ${showClear ? "h-dvh overflow-hidden" : "min-h-dvh"}`} style={{ paddingBottom: Math.max(dockHeight, 24) }}>
      <div className="flex items-center gap-2 px-1">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden">
          <CatFace className="h-8 w-8" />
        </span>
        <p className="text-sm font-black tracking-tight">にゃんどく</p>
        <button
          type="button"
          data-testid="cat-room-open"
          className="ml-auto flex h-8 items-center gap-1 rounded-full bg-white px-2.5 text-xs font-black text-[#3d302c] ring-1 ring-[#e7dacf]"
          onClick={() => setRoomOpen(true)}
        >
          <PawPrint className="h-4 w-4 text-[#e07a5f]" />
          <span data-testid="paw-points">{save.wallet.points}</span>
        </button>
        <button
          type="button"
          data-testid="settings"
          className="rounded-full bg-white px-3 py-1.5 text-xs font-black text-[#7a635c] ring-1 ring-[#e7dacf]"
          onClick={() => setSettingsOpen(true)}
        >
          設定
        </button>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex h-10 items-center gap-1 rounded-full bg-white px-2.5 shadow-[0_4px_10px_rgba(78,64,55,0.08)] ring-1 ring-[#f0e4dc]">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden">
            <CatFace className="h-6 w-6" />
          </span>
          <p className="text-sm font-black" data-testid="progress">
            <span className="text-[#2f8f6e]">{report.catCount}</span>
            <span className="text-[#7a635c]">/{puzzle.size}</span>
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <IconButton label="レベル" testId="levels" pressed={levelsOpen} onClick={() => setLevelsOpen((open) => !open)}>
            <LayoutGrid className="h-4 w-4" />
          </IconButton>
          <IconButton label="ヒント" testId="hint" pressed={hintIndex !== null} tone="teal" onClick={hint}>
            <Lightbulb className="h-4 w-4" />
          </IconButton>
          <IconButton label="戻す" testId="undo" onClick={undo}>
            <Undo2 className="h-4 w-4" />
          </IconButton>
          <IconButton label="リセット" testId="reset" onClick={reset}>
            <RotateCcw className="h-4 w-4" />
          </IconButton>
          <IconButton label="ルール" testId="rules" onClick={onRules}>
            <CircleHelp className="h-4 w-4" />
          </IconButton>
        </div>
      </div>

      <h1 className="mt-3 text-center text-[1.7rem] font-black tracking-tight">{levelTitle(puzzle)}</h1>
      <p className="text-center text-[11px] font-black tracking-[0.14em] text-[#8b746d]">難易度</p>
      <div className="mx-auto mt-2 flex w-fit items-center rounded-full bg-white p-1 shadow-[0_4px_12px_rgba(78,64,55,0.08)]">
        {(["normal", "hard", "ultra"] as const).map((difficulty) => {
          const selected = puzzle.difficulty === difficulty;
          return (
            <button
              key={difficulty}
              type="button"
              data-testid={`mode-${difficulty}`}
              aria-pressed={selected}
              className={`rounded-full px-3 py-2 text-xs font-black ${selected ? "bg-[#3d302c] text-white" : "text-[#8b746d]"}`}
              onClick={() => {
                if (selected) return;
                void loadPack(difficulty).then((pack) => {
                  const next = pack[0];
                  if (next) onPlay(next);
                });
              }}
            >
              {DIFFICULTY_LABEL[difficulty]}
            </button>
          );
        })}
      </div>

      <section className={`mt-4 rounded-[28px] bg-white p-3 shadow-[0_10px_28px_rgba(78,64,55,0.08)] ${showClear ? "flex min-h-0 flex-1 flex-col" : ""}`}>
        {levelsOpen ? (
          SAMPLE_LEVELS ? (
            <LevelSampler
              difficulty={puzzle.difficulty}
              levels={levels}
              currentId={puzzle.id}
              clearedIds={clearedIds}
              ratingOf={(id) => ratingFor(save, id)?.rating ?? null}
              onEditRating={setEditingId}
              editing={editingId ? <LevelRating puzzleId={editingId} save={save} onRated={onRated} /> : null}
              onPick={(next) => {
                setLockNote(null);
                setLevelsOpen(false);
                const full = puzzleById(next.id);
                if (full && full.id !== puzzle.id) onPlay(full);
              }}
            />
          ) : (
            <LevelGrid
              difficulty={puzzle.difficulty}
              levels={levels}
              currentId={puzzle.id}
              clearedIds={clearedIds}
              unlocked={openCount}
              lockNote={lockNote}
              ratingOf={(id) => ratingFor(save, id)?.rating ?? null}
              onEditRating={setEditingId}
              editing={editingId ? <LevelRating puzzleId={editingId} save={save} onRated={onRated} /> : null}
              onPick={(next) => {
                if (next.level > openCount) {
                  const message = `レベル ${next.level}はまだロックされています。`;
                  setLockNote(message);
                  setStatus(message);
                  return;
                }
                setLockNote(null);
                setLevelsOpen(false);
                const full = puzzleById(next.id);
                if (full && full.id !== puzzle.id) onPlay(full);
              }}
            />
          )
        ) : (
          <div ref={boardRef} className={showClear ? "board-stage min-h-0 flex-1" : undefined}>
            <div className={showClear ? "board-fit" : "relative"}>
              <div className={showBanner ? "brightness-[0.72] blur-[1.5px]" : undefined}>
                <Board
                  puzzle={puzzle}
                  user={user}
                  conflicts={conflictSet}
                  hintIndex={hintIndex}
                  preview={preview}
                  moods={moods}
                  cheer={playing ? { smiled, hopping } : null}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerCancel}
                />
              </div>
              {showBanner ? (
                <div data-testid="win-screen" className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#3d302c]/25 p-2">
                  <div data-testid="clear-banner" className="clear-banner pointer-events-none w-full max-w-[15rem] rounded-[28px] bg-[#fffdf8] px-4 py-3 text-center shadow-[0_16px_40px_rgba(61,48,44,0.18)]">
                    <CatFace mood="smile" className="mx-auto h-14 w-14" sizes="56px" />
                    <h2 className="mt-1 text-4xl font-black leading-none">クリア！</h2>
                    {gained > 0 ? (
                      <p className="mt-1 text-lg font-black text-[#e07a5f]" data-testid="awarded-points">
                        +{gained}
                      </p>
                    ) : null}
                    <p className="mt-1 text-xs font-black text-[#7a635c]" data-testid="clear-time">
                      クリアタイム {formatTime(shown)}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {report.solved && !playing ? null : (
          <p
            data-testid="status"
            aria-live="polite"
            className="mt-3 rounded-full bg-white px-4 py-3 text-center text-sm font-bold text-[#7a635c] ring-1 ring-[#f0e4dc]"
          >
            {conflictStatus(report) ?? status}
          </p>
        )}
      </section>
      {report.solved ? (
        <div ref={dockRef} data-testid="action-dock" className="fixed inset-x-0 bottom-0 z-40 bg-[#fffaf8]">
          <div className="mx-auto flex w-full max-w-[560px] flex-col gap-2 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {!playing && newly > 0 ? (
              <p data-testid="unlocked-note" className="text-center text-[11px] font-bold leading-4 text-[#2f8f6e]">
                新たに{newly}個のレベルが解放されました。
              </p>
            ) : null}
            {!playing && !upcomingOpen ? (
              <p className="text-center text-[11px] font-bold leading-4 text-[#7a635c]">
                {upcoming ? "次のレベルはまだロックされています。" : "現在遊べるレベルはすべてクリア済みです。"}
              </p>
            ) : null}
            {playing ? null : (
              <RatingBar
                value={currentRating?.rating ?? null}
                reasons={currentRating?.reasons ?? []}
                text={currentRating?.text ?? ""}
                onRate={(rating) => saveRating(puzzle.id, { rating, reasons: [] }, shown, mistakes, onRated)}
                onReasons={(reasons) => saveRating(puzzle.id, { reasons }, shown, mistakes, onRated)}
                onText={(text) => saveRating(puzzle.id, { text }, shown, mistakes, onRated)}
              />
            )}
            {upcomingOpen && upcoming ? (
              <button
                type="button"
                data-testid="next-level"
                className="h-12 w-full rounded-full bg-[#3d302c] text-base font-black text-white"
                onClick={() => onPlay(upcoming)}
              >
                次へ
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {playing ? (
        <ClearCelebration
          elapsed={cheer.elapsed}
          burstAt={marks.burstAt}
          titleAt={marks.titleAt}
          fancy={puzzle.difficulty === "ultra"}
          reduced={reduced}
          seed={puzzle.level + cats.length}
          points={gained}
          onSkip={cheer.skip}
        />
      ) : null}
      {roomOpen ? (
        <CatRoom
          save={save}
          onClose={() => setRoomOpen(false)}
          onBuyCat={(id) => shop((file) => buyAvatar(file, id), onRated)}
          onSelectCat={(id) => {
            shop((file) => selectAvatar(file, id), onRated);
          }}
          onBuyItem={(id) => shop((file) => buyAccessory(file, id), onRated)}
          onToggleItem={(id) => {
            shop((file) => toggleAccessory(file, id), onRated);
          }}
        />
      ) : null}
      {settingsOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#3d302c]/35 p-3 sm:items-center">
          <div role="dialog" aria-modal="true" aria-labelledby="settings-title" className="w-full max-w-md rounded-[28px] bg-[#fff7f4] p-4">
            <h2 id="settings-title" className="text-lg font-black">
              設定
            </h2>
            <div className="mt-3 grid gap-2">
              <SettingRow label="効果音" detail="クリアしたときの音" pressed={save.settings.sound} onClick={() => onSettings({ sound: !save.settings.sound })} />
              <SettingRow label="振動" detail="クリアしたときの振動" pressed={save.settings.vibrate} onClick={() => onSettings({ vibrate: !save.settings.vibrate })} />
            </div>
            <SaveTools json={JSON.stringify(save)} onImport={onImport} />
            <button type="button" className="mt-4 h-11 w-full rounded-full bg-[#3d302c] text-sm font-black text-white" onClick={() => setSettingsOpen(false)}>
              とじる
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function shop(run: (file: SaveFile) => boolean, onRated: () => void): boolean {
  let ok = false;
  updateSave((file) => {
    ok = run(file);
  });
  onRated();
  return ok;
}

function saveRating(
  puzzleId: string,
  patch: { rating?: RatingValue; reasons?: string[]; text?: string },
  solveMs: number | null,
  mistakeCount: number | null,
  onRated: () => void,
) {
  updateSave((file) => {
    const current = ratingFor(file, puzzleId);
    const rating = patch.rating ?? current?.rating;
    if (!rating) return;
    recordRating(file, puzzleId, {
      rating,
      reasons: patch.reasons ?? current?.reasons ?? [],
      text: patch.text ?? current?.text ?? "",
      solveMs,
      mistakes: mistakeCount,
    });
  });
  onRated();
  void flushOutbox();
}

function LevelRating({ puzzleId, save, onRated }: { puzzleId: string; save: SaveFile; onRated: () => void }) {
  const rating = ratingFor(save, puzzleId);
  const best = save.progress.cleared[stablePuzzleId(puzzleId)]?.bestMs ?? null;
  return (
    <div className="mb-3 rounded-2xl bg-[#fff7f4] p-2 ring-1 ring-[#f0e4dc]">
      <RatingBar
        value={rating?.rating ?? null}
        reasons={rating?.reasons ?? []}
        text={rating?.text ?? ""}
        onRate={(next) => saveRating(puzzleId, { rating: next, reasons: [] }, best, null, onRated)}
        onReasons={(reasons) => saveRating(puzzleId, { reasons }, best, null, onRated)}
        onText={(text) => saveRating(puzzleId, { text }, best, null, onRated)}
      />
    </div>
  );
}

function SettingRow({ label, detail, pressed, onClick }: { label: string; detail: string; pressed: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={pressed} className="flex items-center justify-between rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-[#f0e4dc]" onClick={onClick}>
      <span>
        <span className="block text-sm font-black">{label}</span>
        <span className="block text-xs font-bold text-[#7a635c]">{detail}</span>
      </span>
      <span className={`rounded-full px-3 py-1 text-xs font-black ${pressed ? "bg-[#e5f6ea] text-[#2f8f6e]" : "bg-[#f3eeeb] text-[#8b746d]"}`}>{pressed ? "オン" : "オフ"}</span>
    </button>
  );
}

function LevelGrid({
  difficulty,
  levels,
  currentId,
  clearedIds,
  unlocked,
  lockNote,
  ratingOf,
  onEditRating,
  editing,
  onPick,
}: {
  difficulty: Difficulty;
  levels: { id: string; level: number }[];
  currentId: string;
  clearedIds: Set<string>;
  unlocked: number;
  lockNote: string | null;
  ratingOf?: (id: string) => RatingValue | null;
  onEditRating?: (id: string) => void;
  editing?: ReactNode;
  onPick: (puzzle: { id: string; level: number }) => void;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-black">{DIFFICULTY_LABEL[difficulty]}レベル</h2>
        <p className="rounded-full bg-[#e5f6ea] px-2.5 py-1 text-xs font-black text-[#2f8f6e]" data-testid="unlocked-count">
          {unlocked}/{levels.length} 解放済み
        </p>
      </div>
      {lockNote ? (
        <p className="mb-3 text-center text-sm font-bold text-[#b14b5c]" data-testid="lock-message">
          {lockNote}
        </p>
      ) : null}
      {editing}
      <div className="max-h-[68vh] overflow-y-auto pr-1">
        <div className="grid grid-cols-5 gap-2">
          {levels.map((level) => {
            const current = level.id === currentId;
            const cleared = clearedIds.has(level.id);
            const locked = level.level > unlocked;
            const rating = ratingOf?.(level.id) ?? null;
            return (
              <div key={level.id} className="relative">
                <button
                  type="button"
                  data-testid={`level-${level.id}`}
                  data-locked={locked ? "true" : "false"}
                  aria-current={current ? "true" : undefined}
                  className={`flex h-12 w-full items-center justify-center rounded-2xl text-sm font-black ${
                    locked
                      ? "bg-[#f6f1ee] text-[#b7a59d]"
                      : current
                        ? "bg-[#3d302c] text-white"
                        : "bg-[#fff7f4] text-[#3d302c] ring-1 ring-[#f0e4dc]"
                  }`}
                  onClick={() => onPick(level)}
                >
                  <span className="flex flex-col items-center leading-none">
                    <span>{level.level}</span>
                    {locked ? <Lock className="mt-0.5 h-3 w-3" aria-hidden="true" /> : null}
                  </span>
                  {cleared ? <span className="sr-only">クリア済み</span> : null}
                  {locked ? <span className="sr-only">ロック</span> : null}
                </button>
                {rating && onEditRating ? (
                  <button
                    type="button"
                    data-testid={`rating-mark-${level.id}`}
                    className="absolute top-0.5 right-0.5 h-4 min-w-4 rounded-full bg-white px-0.5 text-[8px] leading-4 font-black text-[#3d302c]"
                    onClick={() => onEditRating(level.id)}
                  >
                    {rating === "good" ? "G" : rating === "bad" ? "B" : "ふ"}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function IconButton({
  label,
  testId,
  pressed = false,
  tone = "dark",
  onClick,
  children,
}: {
  label: string;
  testId: string;
  pressed?: boolean;
  tone?: "dark" | "teal";
  onClick: () => void;
  children: ReactNode;
}) {
  const active = pressed ? (tone === "teal" ? "ring-2 ring-[#67c5bf] text-[#1f7f78]" : "bg-[#3d302c] text-white ring-[#3d302c]") : "bg-white text-[#7a635c] ring-[#e7dacf]";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      data-testid={testId}
      title={label}
      className={`flex h-10 w-10 items-center justify-center rounded-full shadow-[0_4px_10px_rgba(78,64,55,0.12)] ring-1 ${active}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function openingStatus(puzzle: Puzzle, resumed: boolean, dirty: boolean): string {
  const label = levelTitle(puzzle);
  if (resumed && dirty) return `続きから再開します。${label}の準備ができました。`;
  if (puzzle.givens.length > 0) return "固定されたネコから始めましょう。";
  return `${label}を読み込みました。今回は固定ネコがありません。`;
}

function levelTitle(puzzle: Puzzle): string {
  if (puzzle.difficulty === "hard") return `ハード レベル ${puzzle.level}`;
  if (puzzle.difficulty === "ultra") return `超難問 レベル ${puzzle.level}`;
  return `レベル ${puzzle.level}`;
}

function nextLevel(puzzle: Puzzle): Puzzle | undefined {
  const meta = metasFor(puzzle.difficulty).find((item) => item.level === puzzle.level + 1);
  return meta ? puzzleById(meta.id) : undefined;
}

function coord(puzzle: Puzzle, index: number): string {
  const row = Math.floor(index / puzzle.size) + 1;
  const col = (index % puzzle.size) + 1;
  return `${row}行目、${col}列目`;
}

function actionMessage(puzzle: Puzzle, index: number, next: CellUser): string {
  const where = coord(puzzle, index);
  if (next === "mark") return `${where}に×印を付けました。`;
  if (next === "cat") return `${where}にネコを置きました。`;
  return `${where}を空に戻しました。`;
}

function lastPlacedCat(history: Change[][]): number | null {
  for (let step = history.length - 1; step >= 0; step -= 1) {
    const batch = history[step];
    if (!batch) continue;
    for (let index = batch.length - 1; index >= 0; index -= 1) {
      if (batch[index]?.next === "cat") return batch[index].index;
    }
  }
  return null;
}

function fold(state: { elapsedMs: number; runningSince: number | null }): { elapsedMs: number } {
  const extra = state.runningSince ? Math.max(0, Date.now() - state.runningSince) : 0;
  return { elapsedMs: state.elapsedMs + extra };
}

function writeRecord(puzzle: Puzzle, state: { user: CellUser[]; history: Change[][]; elapsedMs: number; runningSince: number | null; hintsUsed: number; mistakes: number }) {
  const folded = fold(state);
  updateSave((file) => {
    file.lastPuzzleId = puzzle.id;
    file.games[puzzle.id] = {
      puzzleId: puzzle.id,
      user: state.user,
      history: state.history,
      elapsedMs: folded.elapsedMs,
      timerActive: state.runningSince !== null,
      hintsUsed: state.hintsUsed,
      mistakes: state.mistakes,
    };
  });
}
