import { ArrowLeft, ChevronDown, Flame, Lightbulb, Lock, RotateCcw, Settings as Gear, Undo2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { CATALOG, loadPack, metasFor, openLevelCount, puzzleById } from "../game/catalog.ts";
import { awardFor } from "../game/points.ts";
import { celebrationMarks, cheerOrder } from "../game/celebrate.ts";
import { primeCheerAudio } from "../game/cheer-audio.ts";
import { buildHint, type Hint } from "../game/hint.ts";
import { cellIndexFromPoint } from "../game/hit.ts";
import { DOUBLE_TAP_MS, livesIn, settleTap, STARTING_LIVES, tapResult } from "../game/tap.ts";
import { conflictStatus, evaluateBoard, formatTime, placedCats } from "../game/rules.ts";
import { DIFFICULTY_LABEL, type CellUser, type Difficulty, type Puzzle } from "../game/types.ts";
import { UNLOCK_ALL } from "../env.ts";
import { LevelSampler, SAMPLE_LEVELS } from "@nyandoku/level-sample";
import { flushOutbox } from "../feedback/flush.ts";
import { buyAccessory, buyAvatar, clearedPuzzleIds, freshUser, isCleared, lastPlayedId, ratingFor, recordFor, recordRating, selectAvatar, stablePuzzleId, toggleAccessory, updateSave, type Change, type RatingValue, type SaveFile, type Settings } from "../storage.ts";
import { paintFor } from "../game/palette.ts";
import { switchChoice, type SwitchChoice } from "../game/switch-target.ts";
import { Board } from "./Board.tsx";
import { CatFace, Niboshi } from "./CatFace.tsx";
import { CatRoom } from "./CatRoom.tsx";
import { ClearCelebration } from "./ClearCelebration.tsx";
import { RatingBar } from "./RatingBar.tsx";
import { SaveTools } from "./SaveTools.tsx";
import { PlayLogTools } from "./PlayLogTools.tsx";
import { logPlay, type PuzzleRef } from "../playlog.ts";
import { useCatLife } from "./useCatLife.ts";
import { useCelebration } from "./useCelebration.ts";
import { useReducedMotion } from "./useReducedMotion.ts";

type GameScreenProps = {
  puzzle: Puzzle;
  save: SaveFile;
  resumed: boolean;
  onPlay: (puzzle: Puzzle) => void;
  onClear: (elapsedMs: number, hintsUsed: number, mistakes: number) => void;
  onImport: (raw: string) => Promise<string | null>;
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
  const [lives, setLives] = useState(() => livesIn(initial));
  const [mistakes, setMistakes] = useState(() => STARTING_LIVES - livesIn(initial));
  const [shakeIndex, setShakeIndex] = useState<number | null>(null);
  const [shakeToken, setShakeToken] = useState(0);
  const [hintView, setHint] = useState<{ data: Hint; step: 1 | 2 } | null>(null);
  const [preview, setPreview] = useState<ReadonlySet<number>>(() => new Set());
  const [levelsOpen, setLevelsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [switchNote, setSwitchNote] = useState<string | null>(null);
  const [lockNote, setLockNote] = useState<string | null>(null);
  const [status, setStatus] = useState(() => openingStatus(puzzle, resumed, initial.history.length > 0 || initial.user.some((cell) => cell !== "empty")));
  const [wasCleared] = useState(() => isCleared(save, puzzle.id));
  const [cheerFor, setCheerFor] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [bannerOpen, setBannerOpen] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(0);
  const drag = useRef<Drag | null>(null);
  const userRef = useRef(user);
  const livesRef = useRef(lives);
  const pendingTap = useRef<{ index: number; before: CellUser; at: number; timer: number } | null>(null);
  const won = useRef(false);

  const reduced = useReducedMotion();
  const seenUnsolved = useRef(false);
  const shown = elapsedMs + (runningSince ? Math.max(0, now - runningSince) : 0);
  const cats = placedCats(puzzle, user);
  const report = evaluateBoard(puzzle, cats);
  const conflictSet = new Set(report.conflictCells);
  const live = useRef({ user, history, elapsedMs, runningSince, hintsUsed, mistakes, lives });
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
    livesRef.current = lives;
    live.current = { user, history, elapsedMs, runningSince, hintsUsed, mistakes, lives };
  });

  useEffect(() => {
    window.scrollTo(0, 0);
    setMenuOpen(false);
  }, [puzzle.id]);

  useEffect(() => {
    logPlay(playRef(puzzle), "o");
  }, [puzzle]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && menuRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  useEffect(() => () => cancelPending(), []);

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
  }, [puzzle, user, history, hintsUsed, elapsedMs, runningSince, lives]);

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
    logPlay(playRef(puzzle), "w", undefined, frozen);
    onClear(frozen, live.current.hintsUsed, live.current.mistakes);
  }, [puzzle, onClear, puzzle.difficulty, puzzle.id, report.solved, save.progress.cleared, wasCleared]);

  function ensureTimer() {
    setRunningSince((current) => current ?? Date.now());
  }

  function commit(changes: Change[], message: string) {
    if (changes.length === 0) return;
    ensureTimer();
    setHint(null);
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

  function cancelPending() {
    const pending = pendingTap.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingTap.current = null;
  }

  function remember(changes: Change[], taps: 1 | 2, message: string) {
    ensureTimer();
    setHint(null);
    setStatus(message);
    const change = changes[0]!;
    if (taps === 1) {
      setHistory((current) => [...current, changes].slice(-200));
      return;
    }
    setHistory((current) => {
      const last = current[current.length - 1];
      const entry = last?.[0];
      if (last?.length === 1 && entry && entry.index === change.index && entry.prev === change.prev) {
        return [...current.slice(0, -1), changes];
      }
      return [...current, changes].slice(-200);
    });
  }

  function settle(index: number, before: CellUser, taps: 1 | 2) {
    const placed = tapResult(before, taps);
    const wrong = placed === "cat" && puzzle.solution[Math.floor(index / puzzle.size)] !== index % puzzle.size;
    const applied = settleTap(before, taps, livesRef.current, wrong);
    const change = { index, prev: before, next: applied.cell };
    const extras = applied.cell === "cat" && save.settings.autoMark ? autoMarks(puzzle, userRef.current, index) : [];
    writeCells([change, ...extras]);
    const ref = playRef(puzzle);
    if (applied.lostLife) logPlay(ref, "l", index);
    logPlay(ref, applied.cell === "cat" ? "c" : applied.cell === "mark" ? "x" : "e", index);
    if (applied.lostLife && applied.lives <= 0) logPlay(ref, "g");
    remember([change, ...extras], taps, applied.lostLife ? lostMessage(puzzle, index, applied.lives) : actionMessage(puzzle, index, applied.cell));
    if (applied.lostLife) {
      livesRef.current = applied.lives;
      setLives(applied.lives);
      setMistakes(STARTING_LIVES - applied.lives);
      setShakeIndex(index);
      setShakeToken((token) => token + 1);
    }
    if (applied.cell === "cat") {
      primeCheerAudio();
      life.noticeCat(index, placedCats(puzzle, userRef.current));
      if (extras.length > 0) life.noticeMarks(extras.map((item) => item.index));
    } else if (applied.cell === "mark") {
      life.noticeMarks([index]);
    } else {
      life.touch();
    }
  }

  function tapCell(index: number) {
    if (report.solved || livesRef.current <= 0) return;
    if (puzzle.givens.includes(index)) {
      setStatus("固定ネコは動かせません。");
      return;
    }
    const now = Date.now();
    const pending = pendingTap.current;
    if (pending && pending.index === index && now - pending.at <= DOUBLE_TAP_MS) {
      window.clearTimeout(pending.timer);
      pendingTap.current = null;
      settle(index, pending.before, 2);
      return;
    }
    cancelPending();
    const before = userRef.current[index] ?? "empty";
    settle(index, before, 1);
    const timer = window.setTimeout(() => {
      if (pendingTap.current?.at === now) pendingTap.current = null;
    }, DOUBLE_TAP_MS);
    pendingTap.current = { index, before, at: now, timer };
  }

  function canPaint(index: number): boolean {
    if (report.solved || puzzle.givens.includes(index)) return false;
    return (userRef.current[index] ?? "empty") !== "cat";
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!boardRef.current || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (livesRef.current <= 0) return;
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
      if (commitStroke) tapCell(current.origin);
      return;
    }
    cancelPending();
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
    for (const change of changes) logPlay(playRef(puzzle), "x", change.index);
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
    if (livesRef.current <= 0) {
      setStatus("ゲームオーバーです。");
      return;
    }
    cancelPending();
    life.noticeUndo();
    if (live.current.history.length > 0) logPlay(playRef(puzzle), "u");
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
      setHint(null);
      setStatus("直前の手を戻しました。");
      return current.slice(0, -1);
    });
  }

  function hint() {
    if (livesRef.current <= 0) {
      setStatus("ゲームオーバーです。");
      return;
    }
    if (report.solved) {
      setStatus("ボードはクリア済みです。");
      return;
    }
    const data = hintView?.step === 1 ? hintView.data : buildHint(puzzle, userRef.current);
    if (!data) {
      setStatus("正解のネコはすべて配置されています。");
      return;
    }
    const step: 1 | 2 = hintView?.step === 1 || data.kind !== "move" ? 2 : 1;
    if (step === 1 || data.kind !== "move") setHintsUsed((count) => count + 1);
    logPlay(playRef(puzzle), "h", data.targets[0]);
    setHint({ data, step });
    if (step === 2) life.noticeHint(data.targets[0]!);
    setStatus(step === 1 ? "ヒント：光っているところを見てみましょう。" : "ヒント：枠のマスを確かめましょう。");
  }

  function reset() {
    cancelPending();
    logPlay(playRef(puzzle), "r");
    const blank = freshUser(puzzle.size);
    userRef.current = blank;
    livesRef.current = STARTING_LIVES;
    setUser(blank);
    setHistory([]);
    setElapsedMs(0);
    setRunningSince(null);
    setHintsUsed(0);
    setLives(STARTING_LIVES);
    setMistakes(0);
    setShakeIndex(null);
    setHint(null);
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
  const gained = report.solved && !wasCleared ? awardFor(puzzle, lives === STARTING_LIVES) : 0;
  const over = lives <= 0;
  const currentRating = ratingFor(save, puzzle.id);
  const showBanner = report.solved && !playing && bannerOpen;
  const showClear = report.solved && !playing && !levelsOpen;

  function choiceFor(difficulty: Difficulty): SwitchChoice {
    const metas = metasFor(difficulty);
    const ids = new Set(metas.filter((meta) => clearedIds.has(meta.id) || (report.solved && meta.id === puzzle.id)).map((meta) => meta.id));
    const open = openLevelCount(metas.length, ids.size, UNLOCK_ALL, save.progress.unlockFloor[difficulty] ?? 0);
    return switchChoice({ metas, clearedIds: ids, openCount: open, lastPlayedId: lastPlayedId(save, difficulty) });
  }

  function chooseDifficulty(difficulty: Difficulty) {
    const choice = choiceFor(difficulty);
    if (choice.locked || !choice.id) {
      setSwitchNote(choice.reason);
      return;
    }
    void loadPack(difficulty).then((pack) => {
      const next = pack.find((item) => item.id === choice.id);
      if (!next) return;
      cancelPending();
      writeRecord(puzzle, live.current);
      setSwitchNote(null);
      setMenuOpen(false);
      if (next.id !== puzzle.id) onPlay(next);
    });
  }

  return (
    <main data-testid="play-screen" className={`mx-auto flex w-full max-w-[560px] flex-col px-2 pt-[max(0.35rem,env(safe-area-inset-top))] ${showClear ? "h-dvh overflow-hidden" : "min-h-dvh"}`} style={{ paddingBottom: showClear ? Math.max(dockHeight, 8) : 12 }}>
      <header ref={menuRef} className="relative grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-1">
        <button
          type="button"
          data-testid="levels"
          aria-label="レベル一覧"
          aria-pressed={levelsOpen}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#8d5e4a] shadow-[0_4px_12px_rgba(120,80,60,0.1)]"
          onClick={() => setLevelsOpen((open) => !open)}
        >
          <ArrowLeft className="h-6 w-6" />
        </button>
        <div className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,0.75fr)_minmax(0,1.2fr)] items-center text-center text-[#8d5e4a]">
          <div>
            <p className="text-lg font-black leading-none">レベル</p>
            <h1 className="mt-1 text-[1.7rem] font-black leading-none">
              <span className="sr-only">{levelTitle(puzzle)}</span>
              <span aria-hidden="true">{puzzle.level}</span>
            </h1>
          </div>
          <div>
            <p className="text-lg font-black leading-none">スコア</p>
            <button type="button" data-testid="cat-room-open" aria-label="ねこ部屋" className="mt-1 text-[1.7rem] font-black leading-none" onClick={() => setRoomOpen(true)}>
              <span data-testid="paw-points">{save.wallet.points}</span>
            </button>
          </div>
          <div>
            <p className="text-lg font-black leading-none">難易度</p>
            <button
              type="button"
              data-testid="difficulty-menu"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              className="mt-0.5 flex min-h-11 w-full min-w-11 items-center justify-center gap-0.5 text-lg leading-none font-black"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span data-testid="difficulty-label">{DIFFICULTY_LABEL[puzzle.difficulty]}</span>
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
        <button
          type="button"
          data-testid="settings"
          aria-label="設定"
          className="flex h-12 w-12 items-center justify-center justify-self-end rounded-full bg-white text-[#8d5e4a] shadow-[0_4px_12px_rgba(120,80,60,0.1)]"
          onClick={() => setSettingsOpen(true)}
        >
          <Gear className="h-6 w-6" />
        </button>
        {menuOpen ? (
          <div data-testid="difficulty-sheet" className="absolute inset-x-0 top-full z-30 px-1 pt-2">
            <div role="dialog" aria-label="難易度" className="rounded-[22px] bg-white p-1.5 text-[#8d5e4a] shadow-[0_12px_32px_rgba(61,48,44,0.16)]">
              {(["normal", "hard", "ultra"] as const).map((difficulty) => {
                const choice = choiceFor(difficulty);
                const selected = difficulty === puzzle.difficulty;
                return (
                  <button
                    key={difficulty}
                    type="button"
                    data-testid={`difficulty-option-${difficulty}`}
                    data-locked={choice.locked ? "true" : "false"}
                    className={`flex min-h-11 w-full items-center gap-2 rounded-2xl px-3 text-left text-base font-black ${selected ? "bg-[#f6ebe4]" : ""}`}
                    onClick={() => chooseDifficulty(difficulty)}
                  >
                    <Flame className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span className="flex-1">{DIFFICULTY_LABEL[difficulty]}</span>
                    {choice.locked ? (
                      <span className="flex max-w-[12rem] items-center gap-1 text-right text-xs leading-tight font-bold">
                        <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {choice.reason}
                      </span>
                    ) : (
                      <span data-testid={`difficulty-progress-${difficulty}`}>
                        {choice.cleared}/{choice.total}
                      </span>
                    )}
                  </button>
                );
              })}
              {switchNote ? <p className="px-3 py-1 text-xs font-bold">{switchNote}</p> : null}
            </div>
          </div>
        ) : null}
      </header>

      <div className="mx-auto mt-2 flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 shadow-[0_4px_12px_rgba(120,80,60,0.08)]" data-testid="lives" data-lives={lives}>
        {Array.from({ length: STARTING_LIVES }, (_, index) => {
          const filled = index < lives;
          const dropped = !filled && index === lives && shakeToken > 0;
          return <Niboshi key={index} filled={filled} className={dropped ? "heart-drop" : ""} />;
        })}
      </div>

      <RuleStrip />

      <section className={`mt-5 ${showClear ? "flex min-h-0 flex-1 flex-col" : ""}`}>
        {levelsOpen ? (
          <>
          <DifficultySwitch
            current={puzzle.difficulty}
            onPick={(difficulty) => {
              if (difficulty === puzzle.difficulty) return;
              void loadPack(difficulty).then((pack) => {
                const next = pack[0];
                if (!next) return;
                setLevelsOpen(false);
                onPlay(next);
              });
            }}
          />
          {SAMPLE_LEVELS ? (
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
          )}
          </>
        ) : (
          <>
          <div ref={boardRef} className={showClear ? "board-stage min-h-0 flex-1" : undefined}>
            <div className={showClear ? "board-fit" : "relative mx-auto w-full"}>
              {showClear ? (
                <span className="sr-only" data-testid="progress">
                  {report.catCount}/{puzzle.size}
                </span>
              ) : (
                <RegionCats puzzle={puzzle} user={user} catCount={report.catCount} />
              )}
              <div className="relative rounded-[22px] bg-white px-1.5 pt-2 pb-1.5 shadow-[0_8px_20px_rgba(120,80,60,0.08)]">
                <div className="relative">
                  <div className={showBanner || over ? "brightness-[0.72] blur-[1.5px]" : undefined}>
                    <Board
                      puzzle={puzzle}
                      user={user}
                      conflicts={conflictSet}
                      hint={hintView ? { targets: hintView.step === 2 ? hintView.data.targets : [], focus: hintView.step === 2 ? hintView.data.focus : hintView.data.lookFocus, becomes: hintView.data.becomes } : null}
                      preview={preview}
                      moods={moods}
                      cheer={playing ? { smiled, hopping } : null}
                      shakeIndex={shakeIndex}
                      shakeToken={shakeToken}
                      onPointerDown={onPointerDown}
                      onPointerMove={onPointerMove}
                      onPointerUp={onPointerUp}
                      onPointerCancel={onPointerCancel}
                    />
                  </div>
                  {over ? (
                    <div data-testid="game-over" className="absolute inset-0 z-10 flex items-center justify-center bg-[#3d302c]/20 p-2">
                      <div data-testid="game-over-card" className="clear-banner w-full max-w-[15rem] rounded-[28px] bg-[#fffdf8] px-4 py-3 text-center shadow-[0_16px_40px_rgba(61,48,44,0.18)]">
                        <CatFace mood="worry" className="mx-auto h-16 w-16" sizes="64px" />
                        <h2 className="mt-1 text-2xl font-black whitespace-nowrap leading-none">ゲームオーバー</h2>
                        <div className="mt-3 grid gap-2">
                          <button type="button" data-testid="retry" className="h-10 rounded-full bg-[#8d5e4a] text-sm font-black text-white" onClick={reset}>
                            もう一度
                          </button>
                          <button type="button" data-testid="to-levels" className="h-10 rounded-full bg-white text-sm font-black text-[#8d5e4a] ring-1 ring-[#eadfd8]" onClick={() => setLevelsOpen(true)}>
                            一覧へ
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                  {showBanner ? (
                    <div data-testid="win-screen" className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#3d302c]/20 p-2">
                      <div data-testid="clear-banner" className="clear-banner pointer-events-none w-full max-w-[15rem] rounded-[28px] bg-[#fffdf8] px-4 py-3 text-center shadow-[0_16px_40px_rgba(61,48,44,0.18)]">
                        <CatFace mood="smile" className="mx-auto h-14 w-14" sizes="56px" />
                        <h2 className="mt-1 text-3xl font-black whitespace-nowrap leading-none">クリア！</h2>
                        {gained > 0 ? (
                          <p className="mt-1 text-lg font-black text-[#e07a5f]" data-testid="awarded-points">
                            +{gained}
                          </p>
                        ) : null}
                        <p className="mt-1 text-xs font-black text-[#8d5e4a]" data-testid="clear-time">
                          クリアタイム {formatTime(shown)}
                        </p>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
          {showClear ? null : (
            <div className="mt-3 flex items-start justify-center gap-8">
              <RoundTool label="戻す" testId="undo" onClick={undo}>
                <Undo2 className="h-6 w-6" />
              </RoundTool>
              <RoundTool label="ヒント" testId="hint" pressed={hintView !== null} onClick={hint}>
                <Lightbulb className="h-6 w-6" />
              </RoundTool>
              <RoundTool label="リセット" testId="reset" onClick={reset}>
                <RotateCcw className="h-6 w-6" />
              </RoundTool>
            </div>
          )}
          </>
        )}

        {report.solved && !playing ? null : (
          <p data-testid="status" aria-live="polite" className="mt-2 text-center text-xs font-bold text-[#8d5e4a]">
            {conflictStatus(report) ?? status}
          </p>
        )}
      </section>
      {hintView && !report.solved && !over ? (
        <HintCard step={hintView.step} text={hintView.step === 1 ? hintView.data.look : hintView.data.show} onClose={() => setHint(null)} />
      ) : null}
      {report.solved ? (
        <div ref={dockRef} data-testid="action-dock" className="fixed inset-x-0 bottom-0 z-40 bg-[#f7f2ef]">
          <div className="mx-auto flex w-full max-w-[560px] flex-col gap-2 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {!playing && newly > 0 ? (
              <p data-testid="unlocked-note" className="text-center text-[11px] font-bold leading-4 text-[#23735a]">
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
                className="h-12 w-full rounded-full bg-[#8d5e4a] text-base font-black text-white"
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
            <button
              type="button"
              data-testid="rules"
              className="mt-3 h-11 w-full rounded-full bg-white text-sm font-black text-[#8d5e4a] ring-1 ring-[#eadfd8]"
              onClick={() => {
                setSettingsOpen(false);
                onRules();
              }}
            >
              遊び方
            </button>
            <div className="mt-3 grid gap-2">
              <SettingRow label="自動で×" detail="ねこを置くと、置けないマスに×" pressed={save.settings.autoMark} onClick={() => onSettings({ autoMark: !save.settings.autoMark })} />
              <SettingRow label="効果音" detail="クリアしたときの音" pressed={save.settings.sound} onClick={() => onSettings({ sound: !save.settings.sound })} />
              <SettingRow label="振動" detail="クリアしたときの振動" pressed={save.settings.vibrate} onClick={() => onSettings({ vibrate: !save.settings.vibrate })} />
            </div>
            <SaveTools json={JSON.stringify(save)} onImport={onImport} />
            <PlayLogTools />
            <button type="button" className="mt-4 h-11 w-full rounded-full bg-[#8d5e4a] text-sm font-black text-white" onClick={() => setSettingsOpen(false)}>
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
  if (patch.rating) {
    const meta = CATALOG.find((level) => level.id === puzzleId);
    if (meta) logPlay(playRef(meta), "a", patch.rating);
  }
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
    <button type="button" aria-pressed={pressed} className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-[#f0e4dc]" onClick={onClick}>
      <span>
        <span className="block text-sm font-black">{label}</span>
        <span className="block text-xs font-bold text-[#7a635c]">{detail}</span>
      </span>
      <span className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-black ${pressed ? "bg-[#e5f6ea] text-[#23735a]" : "bg-[#f3eeeb] text-[#8b746d]"}`}>{pressed ? "オン" : "オフ"}</span>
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
        <p className="rounded-full bg-[#e5f6ea] px-2.5 py-1 text-xs font-black text-[#23735a]" data-testid="unlocked-count">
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

function RoundTool({ label, testId, pressed = false, onClick, children }: { label: string; testId: string; pressed?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      data-testid={testId}
      title={label}
      className={`relative flex h-14 w-14 items-center justify-center rounded-full bg-white text-[#8d5e4a] shadow-[0_6px_16px_rgba(120,80,60,0.12)] ${pressed ? "ring-2 ring-[#4bb5b3]" : ""}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function DifficultySwitch({ current, onPick }: { current: Difficulty; onPick: (difficulty: Difficulty) => void }) {
  return (
    <div className="mb-3 flex justify-center gap-1 rounded-full bg-white p-1 shadow-[0_4px_12px_rgba(120,80,60,0.08)]">
      {(["normal", "hard", "ultra"] as const).map((difficulty) => {
        const selected = current === difficulty;
        return (
          <button
            key={difficulty}
            type="button"
            data-testid={`mode-${difficulty}`}
            aria-pressed={selected}
            className={`min-h-11 rounded-full px-4 text-sm font-black ${selected ? "bg-[#8d5e4a] text-white" : "text-[#8d5e4a]"}`}
            onClick={() => onPick(difficulty)}
          >
            {DIFFICULTY_LABEL[difficulty]}
          </button>
        );
      })}
    </div>
  );
}

// The cat row is an ordinary row above the board card: it takes its own height in the page flow,
// so it can't run into the rule strip or the cells at any screen size.
const REGION_CAT_WIDTH = 60; // % of the row's width, shared by all cats

function RegionCats({ puzzle, user, catCount }: { puzzle: Puzzle; user: readonly CellUser[]; catCount: number }) {
  const paints = paintFor(puzzle);
  const given = new Set(puzzle.givens);
  const placed = Array.from({ length: puzzle.size }, () => false);
  for (let index = 0; index < puzzle.regions.length; index += 1) {
    const state = given.has(index) ? "given" : (user[index] ?? "empty");
    if (state === "cat" || state === "given") placed[puzzle.regions[index]!] = true;
  }
  return (
    <div data-testid="progress" className="pointer-events-none mb-1 flex items-end justify-center">
      <span className="sr-only">
        {catCount}/{puzzle.size}
      </span>
      {paints.map((paint, region) => (
        <span
          key={paint.color}
          data-region={region}
          data-placed={placed[region] ? "true" : "false"}
          aria-hidden="true"
          className="block shrink-0"
          style={{
            width: `${REGION_CAT_WIDTH / puzzle.size}%`,
            aspectRatio: "100 / 110",
            backgroundColor: paint.color,
            opacity: placed[region] ? 1 : 0.38,
            maskImage: "url(/cats/head-silhouette.png)",
            WebkitMaskImage: "url(/cats/head-silhouette.png)",
            maskSize: "contain",
            WebkitMaskSize: "contain",
            maskRepeat: "no-repeat",
            WebkitMaskRepeat: "no-repeat",
            maskPosition: "center bottom",
            WebkitMaskPosition: "center bottom",
          }}
        />
      ))}
    </div>
  );
}

function RuleStrip() {
  return (
    <div data-testid="rule-strip" className="rule-strip mt-2 rounded-[18px] bg-white px-2 py-2 shadow-[0_4px_14px_rgba(120,80,60,0.08)]">
      <div className="grid grid-cols-3 gap-1.5">
        <RuleCard title="1色に1匹">
          <MiniCells cells={["#ae704b", "#ae704b", "#6dbce7", "#ae704b", "cat", "#6dbce7", "#b0d995", "#b0d995", "#6dbce7"]} />
        </RuleCard>
        <RuleCard title={"行と列に\n1匹ずつ"}>
          <MiniCells cells={["x", "x", "cat", "x", "cat", "x", "cat", "x", "x"]} />
        </RuleCard>
        <RuleCard title={"ネコ同士は\n隣接不可"}>
          <MiniCells cells={["x", "x", "x", "x", "cat", "x", "x", "x", "x"]} />
        </RuleCard>
      </div>
    </div>
  );
}

function RuleCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5 px-0.5">
      {children}
      <p className="min-w-0 text-[11px] leading-tight font-black whitespace-pre-line text-[#8d5e4a]">{title}</p>
    </div>
  );
}

function MiniCells({ cells }: { cells: string[] }) {
  return (
    <div className="grid shrink-0 grid-cols-3 gap-0.5">
      {cells.map((cell, index) => (
        <span key={index} className="flex h-3.5 w-3.5 items-center justify-center rounded-[3px]" style={{ background: cell === "x" || cell === "cat" ? "#c4a090" : cell }}>
          {cell === "x" ? <span className="text-[9px] leading-none font-black text-[#f2ffff]">×</span> : null}
          {cell === "cat" ? <span className="h-2 w-2 rounded-full bg-[#3d302c]" /> : null}
        </span>
      ))}
    </div>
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

function lostMessage(puzzle: Puzzle, index: number, lives: number): string {
  const where = coord(puzzle, index);
  if (lives <= 0) return `${where}は違いました。煮干しがなくなりました。`;
  return `${where}は違いました。煮干しが1つ減りました。`;
}

function writeRecord(puzzle: Puzzle, state: { user: CellUser[]; history: Change[][]; elapsedMs: number; runningSince: number | null; hintsUsed: number; mistakes: number; lives: number }) {
  const folded = fold(state);
  updateSave((file) => {
    file.lastPuzzleId = puzzle.id;
    file.progress.lastPlayed = { ...file.progress.lastPlayed, [puzzle.difficulty]: puzzle.id };
    file.games[puzzle.id] = {
      puzzleId: puzzle.id,
      user: state.user,
      history: state.history,
      elapsedMs: folded.elapsedMs,
      timerActive: state.runningSince !== null,
      hintsUsed: state.hintsUsed,
      mistakes: state.mistakes,
      lives: state.lives,
      hash: stablePuzzleId(puzzle.id),
    };
  });
}

function playRef(puzzle: Pick<Puzzle, "id" | "difficulty" | "level" | "size">): PuzzleRef {
  return { id: puzzle.id, difficulty: puzzle.difficulty, level: puzzle.level, size: puzzle.size, stableId: stablePuzzleId(puzzle.id) };
}

/**
 * Floats over the header, never over the board, so the hint stays in view
 * on short screens where the area under the board is cut off.
 */
function HintCard({ step, text, onClose }: { step: 1 | 2; text: string; onClose: () => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <button
        type="button"
        data-testid="hint-card"
        data-hint-step={String(step)}
        aria-live="polite"
        aria-label={`ヒント。${text}。タップで閉じます。`}
        onClick={onClose}
        className="pointer-events-auto flex w-full max-w-[30rem] items-start gap-2 rounded-2xl bg-[#fff4d6] px-3 py-2 text-left shadow-[0_8px_20px_rgba(120,80,60,0.16)] ring-1 ring-[#f0dca8]"
      >
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#c98a2b]" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] leading-5 font-bold text-[#6b4a3a]">{text}</span>
          {step === 1 ? <span className="mt-0.5 block text-[11px] leading-4 font-bold text-[#a07a5f]">もう一度ヒントを押すと、答えのマスに枠が付きます。</span> : null}
        </span>
      </button>
    </div>
  );
}

/** Empty cells that a cat on `index` rules out: its row, column, color, and the 8 around it. */
function autoMarks(puzzle: Puzzle, user: readonly CellUser[], index: number): Change[] {
  const size = puzzle.size;
  const row = Math.floor(index / size);
  const col = index % size;
  const region = puzzle.regions[index];
  const given = new Set(puzzle.givens);
  const out: Change[] = [];
  user.forEach((cell, other) => {
    if (other === index || cell !== "empty" || given.has(other)) return;
    const r = Math.floor(other / size);
    const c = other % size;
    if (r === row || c === col || puzzle.regions[other] === region || (Math.abs(r - row) <= 1 && Math.abs(c - col) <= 1)) {
      out.push({ index: other, prev: "empty", next: "mark" });
    }
  });
  return out;
}
