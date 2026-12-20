import { dailyPoints, dayKey } from "../game/daily.ts";
import { InstallButton, IosInstallHint } from "./InstallButton.tsx";
import { Lightbulb, List, Redo2, RotateCcw, Settings as Gear, Undo2 } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ahaFor, markAhaFor } from "../game/aha.ts";
import { chapterOf, nextMeta } from "../game/catalog.ts";
import { CHAPTER_LABEL, chapterNumber } from "../game/chapters.ts";
import { awardFor, CHAPTER_CLEAR_BONUS, treatBonus, treatsLeft } from "../game/points.ts";
import { celebrationMarks, cheerOrder } from "../game/celebrate.ts";
import { ahaChime, meow, primeCheerAudio } from "../game/cheer-audio.ts";
import { buildHint, type Hint } from "../game/hint.ts";
import { cellIndexFromPoint } from "../game/hit.ts";
import { autoMarks, isStartingBoard, startingBoard } from "../game/auto-mark.ts";
import { nudgeAfterMs, rightCatCount } from "../game/stuck.ts";
import { DOUBLE_TAP_MS, livesIn, mistakesIn, settleTap, STARTING_LIVES, tapResult } from "../game/tap.ts";
import { conflictStatus, evaluateBoard, formatTime, placedCats } from "../game/rules.ts";
import type { CellUser, Puzzle } from "../game/types.ts";
import { STORAGE_KEY } from "../env.ts";
import { bestTime, clearedPuzzleIds, freshUser, hasChapterBonus, isCleared, loadSave, pruneFinishedHistory, ratingFor, recordFor, stablePuzzleId, stallOf, updateSave, type Change, type GameRecord, type SaveFile } from "../storage.ts";
import { CHAPTER_COUNTDOWN, chapterStanding, clearsToNextUnlock, metaById, openSteps, opensOnClear, playRef, saveRating } from "../progress.ts";
import { ResetConfirm } from "./ResetConfirm.tsx";
import { paintFor } from "../game/palette.ts";
import { Board } from "./Board.tsx";
import { CatFace, NekoCan } from "./CatFace.tsx";
import { ClearCelebration } from "./ClearCelebration.tsx";
import { RatingBar } from "./RatingBar.tsx";
import { logPlay } from "../playlog.ts";
import { ScreenHeader } from "./ScreenHeader.tsx";
import { useCatLife } from "./useCatLife.ts";
import { useCelebration } from "./useCelebration.ts";
import { useReducedMotion } from "./useReducedMotion.ts";

/** Clears before the clear screen starts pointing at 今日の1問. */
const DAILY_NUDGE_AFTER = 10;

type GameScreenProps = {
  puzzle: Puzzle;
  save: SaveFile;
  /** Where the header's back button goes, as the player reads it: "ホーム" or "レベル一覧". */
  backLabel: string;
  onBack: () => void;
  /** Up to this chapter's level list, from the clear and game-over cards. */
  onLevels: () => void;
  onNext: (id: string) => void;
  /** Opens 今日の1問. Ladder levels only: the clear screen offers it while today's is not cleared. */
  onDaily?: () => void;
  /** 今日の1問: points its first clear gives today, and the streak that clear makes. */
  daily?: { points: number; streak: number };
  /** ランダム: points its first clear gives, and whether another board can be drawn today (then 次の問題 calls onNext). */
  random?: { points: number; label: string; more: boolean };
  onClear: (elapsedMs: number, hintsUsed: number, mistakes: number) => void;
  onRated: () => void;
  onOpenSettings: () => void;
};

type StrokeMode = "mark" | "erase";

/** Smallest board the fit-to-window rule will shrink to. */
const BOARD_MIN_PX = 260;
/** The play screen's bottom padding when no dock is showing (see <main>). */
const PLAY_BOTTOM_PAD_PX = 12;

type Drag = {
  pointerId: number;
  origin: number;
  /** Cells the finger has crossed. Empty when the press cannot start a paint. */
  path: number[];
  paintable: boolean;
  /** "erase" when the press starts on a ×: the stroke clears the ×s it crosses instead of adding them. */
  mode: StrokeMode;
};

export function GameScreen({ puzzle, save, daily: dailyProp, random: randomProp, backLabel, onBack, onLevels, onNext, onDaily, onClear, onRated, onOpenSettings }: GameScreenProps) {
  // A clear is an event (the move that completes the board), not a state of the board. A board
  // that was solved and recorded before opens blank: nothing was cleared on this visit, so the
  // clear screen has nothing to show. A solved board whose clear never reached the save (it
  // should not happen) stays as it is and is recorded once on open.
  const [opening] = useState(() => openingRecord(save, puzzle, dailyProp, randomProp));
  const initial = opening.record;
  // Fixed when the board opens: the clear itself changes what the parent would pass.
  const [daily] = useState(dailyProp);
  const [random] = useState(randomProp);
  /** Not a ladder level: no unlocks, chapter goals, best times or ratings. */
  const offLadder = Boolean(daily || random);
  const markGivens = save.settings.autoMarkGivens;
  // An untouched board (no moves yet) follows the setting; a board in play keeps what is on it.
  const untouched = initial.history.length === 0 && isStartingBoard(puzzle, initial.user);
  const [user, setUser] = useState<CellUser[]>(() => (untouched ? startingBoard(puzzle, markGivens) : initial.user));
  const [history, setHistory] = useState<Change[][]>(initial.history);
  // Moves taken back with 戻す, newest last, for 進む. Only for this visit: any new move clears it.
  const [future, setFuture] = useState<Change[][]>([]);
  const [elapsedMs, setElapsedMs] = useState(initial.elapsedMs);
  const [runningSince, setRunningSince] = useState<number | null>(() => (initial.timerActive ? Date.now() : null));
  const [now, setNow] = useState(() => Date.now());
  const [hintsUsed, setHintsUsed] = useState(initial.hintsUsed);
  const [lives, setLives] = useState(() => livesIn(initial));
  const [mistakes, setMistakes] = useState(() => mistakesIn(initial));
  const [shakeIndex, setShakeIndex] = useState<number | null>(null);
  const [shakeToken, setShakeToken] = useState(0);
  const [aha, setAha] = useState<{ index: number; label: string; token: number } | null>(null);
  const ahaTimer = useRef<number | null>(null);
  /** ひらめき in this attempt, for the clear banner. Not saved: a reload starts the count again. */
  const [ahaCount, setAhaCount] = useState(0);
  /** Cells of ×-ひらめき already shown: the rest of the same reasoning stays quiet. */
  const ahaCovered = useRef(new Set<number>());
  /** A hint since the last right cat: the next cat was not found alone, so it is no ひらめき. */
  const hintedSinceCat = useRef(false);
  useEffect(
    () => () => {
      if (ahaTimer.current !== null) window.clearTimeout(ahaTimer.current);
    },
    [],
  );
  const [hintView, setHint] = useState<{ data: Hint; step: 1 | 2 } | null>(null);
  const [preview, setPreview] = useState<ReadonlySet<number>>(() => new Set());
  const [previewMode, setPreviewMode] = useState<StrokeMode>("mark");
  // A cell just marked by one touch or click: its × appears after a short wait (see .mark-late).
  const [lateMark, setLateMark] = useState<number | null>(null);
  // The cell of a wrong cat, flashed for a moment (Board wrong-flash), and the status line goes red.
  // The cat placed last lands with a small hop (Board cat-land).
  const [landed, setLanded] = useState<number | null>(null);
  const [wrongCat, setWrongCat] = useState<{ index: number; token: number } | null>(null);
  const wrongTimer = useRef<number | null>(null);
  const lostText = useRef<string | null>(null);
  useEffect(() => () => {
    if (wrongTimer.current !== null) window.clearTimeout(wrongTimer.current);
  }, []);
  const [status, setStatus] = useState(() => openingStatus(puzzle, !untouched));
  // Read again on もう一度遊ぶ: a replay of a board cleared on this screen is a re-clear (no points shown).
  const [wasCleared, setWasCleared] = useState(() => isCleared(save, puzzle.id));
  const [today] = useState(() => dayKey(new Date()));
  const chapterBonusIn = (file: SaveFile) => {
    const chapter = metaById(puzzle.id)?.chapter;
    return chapter === undefined || hasChapterBonus(file, chapter);
  };
  const [hadChapterBonus, setHadChapterBonus] = useState(() => chapterBonusIn(save));
  // The best time this save had for the puzzle just before this clear, read when it is solved
  // (a replay on the same screen after 最初から compares with the clear before it). Undefined
  // until solved; null when there was none (a first clear) or for today's puzzle.
  const [bestBefore, setBestBefore] = useState<number | null | undefined>(undefined);
  /**
   * play → (the cat that completes the board) → cheer → (the celebration ends or is skipped) → result.
   * Only event handlers move it: a tap that places the last cat (finish), もう一度遊ぶ / reset (back
   * to play), a board taken over from another tab. Never the board's state at render time.
   */
  const [phase, setPhaseState] = useState<"play" | "cheer" | "result">(opening.recover ? "result" : "play");
  const phaseRef = useRef(phase);
  const setPhase = (next: "play" | "cheer" | "result") => {
    phaseRef.current = next;
    setPhaseState(next);
  };
  const boardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const userRef = useRef(user);
  const livesRef = useRef(lives);
  const pendingTap = useRef<{ index: number; before: CellUser; at: number; timer: number } | null>(null);

  const reduced = useReducedMotion();
  const shown = elapsedMs + (runningSince ? Math.max(0, now - runningSince) : 0);
  const cats = placedCats(puzzle, user);
  const report = evaluateBoard(puzzle, cats);
  const rightCats = rightCatCount(puzzle, cats);
  // Game time of the last new right cat (or a hint, or the start): how long the player has gone without progress.
  // `longest` is the longest such stretch that ended in a right cat: the hardest hunt, sent with the clear.
  // Both are kept with the board (GameRecord.stall), so a board finished on a later visit still counts the hunts before.
  /** Right cats on the board when the player chose ここから続ける; null when not just continued. */
  const [continuedAt, setContinuedAt] = useState<number | null>(null);
  const [progress, setProgress] = useState(() => {
    const stored = stallOf(initial);
    return { count: rightCats, at: stored?.since ?? initial.elapsedMs, longest: stored?.longest ?? 0 };
  });
  if (rightCats !== progress.count) {
    const found = rightCats > progress.count;
    setProgress({ count: rightCats, at: found ? shown : progress.at, longest: found ? Math.max(progress.longest, shown - progress.at) : progress.longest });
  }
  const longestStall = useRef(0);
  longestStall.current = rightCats > progress.count ? Math.max(progress.longest, shown - progress.at) : progress.longest;
  const conflictSet = new Set(report.conflictCells);
  const live = useRef({ user, history, elapsedMs, runningSince, hintsUsed, mistakes, lives, stall: { since: progress.at, longest: progress.longest } });
  const playing = phase === "cheer";
  /** The game has ended in a clear on this visit: the board takes no more moves. */
  const finished = phase !== "play";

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
    onDone: () => setPhase("result"),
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
    live.current = { user, history, elapsedMs, runningSince, hintsUsed, mistakes, lives, stall: { since: progress.at, longest: progress.longest } };
  });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [puzzle.id]);

  useEffect(() => {
    logPlay(playRef(puzzle), "o");
  }, [puzzle]);

  useEffect(() => () => cancelPending(), []);

  // Ctrl+Z / ⌘Z takes back the last move, like the 戻す button; Ctrl+Shift+Z / ⌘⇧Z / Ctrl+Y puts it back, like 進む.
  const undoRef = useRef<() => void>(() => undefined);
  const redoRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const back = key === "z" && !event.shiftKey;
      const forward = (key === "z" && event.shiftKey) || (key === "y" && !event.shiftKey);
      if (!back && !forward) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='dialog']")) return;
      if (document.querySelector("[role='dialog']")) return;
      event.preventDefault();
      if (back) undoRef.current();
      else redoRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The card goes away; when focus was on it, it goes back to the ヒント button, not the page top.
  function putHintAway() {
    const onCard = document.activeElement?.closest("[data-testid='hint-card']") != null;
    setHint(null);
    if (onCard) requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-testid='hint']")?.focus());
  }

  // Escape puts the hint card away, as tapping it does (unless a dialog is open: Escape is its).
  const hintOpen = hintView !== null;
  useEffect(() => {
    if (!hintOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector("[role='dialog']")) return;
      putHintAway();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hintOpen]);

  // Turning "固定ネコのまわりに×" on or off from settings redraws a board nobody has touched yet.
  useEffect(() => {
    if (live.current.history.length > 0 || !isStartingBoard(puzzle, userRef.current)) return;
    const next = startingBoard(puzzle, markGivens);
    if (next.every((cell, i) => cell === userRef.current[i])) return;
    userRef.current = next;
    setUser(next);
  }, [puzzle, markGivens]);

  useEffect(() => {
    if (!runningSince) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [runningSince]);

  // The board this tab last wrote or took from storage. Another tab (a second browser tab, or
  // the home-screen app beside the browser) may play the same puzzle: a tab only writes when
  // it has a move of its own or is the one in front, and it takes over what another tab wrote.
  const synced = useRef<string | null>(null);
  /** Takes over a board another tab saved since our last sync. True when it did. */
  const adoptRef = useRef<() => boolean>(() => false);
  const adoptedAt = useRef(0);
  const actedAt = useRef(0);
  useEffect(() => {
    const acted = () => {
      actedAt.current = performance.now();
    };
    window.addEventListener("pointerdown", acted, true);
    window.addEventListener("keydown", acted, true);
    return () => {
      window.removeEventListener("pointerdown", acted, true);
      window.removeEventListener("keydown", acted, true);
    };
  }, []);

  useEffect(() => {
    const persist = () => {
      const mine = boardSignature(live.current);
      // A tab in the background that took over another tab's board has nothing of its own to
      // save until the player touches it again.
      if (document.visibilityState === "hidden" && adoptedAt.current > actedAt.current) return;
      if (mine === synced.current) {
        // No move of our own since the last sync: if another tab saved meanwhile, take its
        // board instead of writing ours back over it.
        if (adoptRef.current()) return;
        if (document.visibilityState === "hidden") return;
      }
      writeRecord(puzzle, live.current);
      synced.current = mine;
    };
    persist();
    window.addEventListener("pagehide", persist);
    return () => {
      window.removeEventListener("pagehide", persist);
      persist();
    };
  }, [puzzle, user, history, hintsUsed, elapsedMs, runningSince, lives]);

  useEffect(() => {
    if (!runningSince) return;
    const id = window.setInterval(() => {
      // Only the tab in use keeps the clock saved. Two tabs writing whole saves at once
      // would race, and the last write would drop the other tab's moves.
      if (document.visibilityState === "hidden" || !document.hasFocus() || adoptRef.current()) return;
      writeRecord(puzzle, live.current);
      synced.current = boardSignature(live.current);
    }, 5000);
    return () => window.clearInterval(id);
  }, [puzzle, runningSince]);

  useEffect(() => {
    const adopt = () => {
      const record = recordFor(loadSave(), puzzle);
      const stored = { user: record.user, history: record.history, lives: livesIn(record), hintsUsed: record.hintsUsed };
      const theirs = boardSignature(stored);
      if (synced.current === null || theirs === synced.current) return false;
      if (theirs === boardSignature(live.current)) {
        synced.current = theirs;
        return false;
      }
      cancelPending();
      drag.current = null;
      setPreview(new Set());
      synced.current = theirs;
      adoptedAt.current = performance.now();
      userRef.current = record.user;
      livesRef.current = stored.lives;
      const running = record.timerActive && document.visibilityState === "visible" ? Date.now() : null;
      live.current = { ...live.current, ...stored, elapsedMs: record.elapsedMs, runningSince: running, mistakes: mistakesIn(record) };
      setUser(record.user);
      setHistory(record.history);
      setFuture([]);
      setHintsUsed(record.hintsUsed);
      setLives(stored.lives);
      setMistakes(mistakesIn(record));
      setElapsedMs(record.elapsedMs);
      setRunningSince(running);
      setHint(null);
      // The other tab cleared it (and recorded the clear), or started it again: follow without a celebration here.
      const solvedThere = evaluateBoard(puzzle, placedCats(puzzle, record.user)).solved;
      if (solvedThere !== (phaseRef.current !== "play")) setPhase(solvedThere ? "result" : "play");
      setStatus("別の画面で進めた盤面に合わせました。");
      return true;
    };
    adoptRef.current = adopt;
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) adopt();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") adopt();
    };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // cancelPending only touches refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle]);

  /**
   * The clear, called from the tap that placed the last right cat (settle). It stops the clock,
   * records the clear and writes the play log once, then starts the celebration. Undo and redo
   * cannot complete a board: a solved board ends play, so no state before or after a move in the
   * history was solved.
   */
  function finish(cheer: boolean) {
    if (phaseRef.current !== "play") return;
    setPhase(cheer ? "cheer" : "result");
    const frozen = fold(live.current).elapsedMs;
    live.current = { ...live.current, elapsedMs: frozen, runningSince: null };
    setRunningSince(null);
    setElapsedMs(frozen);
    const opened = offLadder || wasCleared ? 0 : opensOnClear(save, puzzle.id);
    setBestBefore(offLadder ? null : bestTime(save, puzzle.id));
    setStatus(
      daily
        ? "今日の1問をクリアしました。また明日も新しい1問が待っています。"
        : random
        ? "クリアしました。"
        : opened > 0
        ? `クリアしました。新たに${opened}個のレベルが解放されました。`
        : "クリアしました。準備ができたら次のレベルへ進みましょう。",
    );
    logPlay(playRef(puzzle), "w", Math.round(longestStall.current), frozen);
    onClear(frozen, live.current.hintsUsed, live.current.mistakes);
  }

  // A solved board whose clear is not in the save: record it once (see openingRecord).
  useEffect(() => {
    if (!opening.recover) return;
    phaseRef.current = "play";
    finish(false);
    // Once, on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The clock stops while the game is out of sight (another app, a locked phone) and goes on
  // when it comes back, so a puzzle left overnight does not get a clear time of hours.
  const pausedByHide = useRef(false);
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (!live.current.runningSince || phaseRef.current !== "play") return;
        const elapsed = fold(live.current).elapsedMs;
        pausedByHide.current = true;
        live.current = { ...live.current, elapsedMs: elapsed, runningSince: null };
        setElapsedMs(elapsed);
        setRunningSince(null);
      } else if (pausedByHide.current) {
        pausedByHide.current = false;
        if (phaseRef.current === "play") setRunningSince((current) => current ?? Date.now());
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  function ensureTimer() {
    setRunningSince((current) => current ?? Date.now());
  }

  function commit(changes: Change[], message: string) {
    if (changes.length === 0) return;
    ensureTimer();
    setHint(null);
    setFuture([]);
    setLateMark(null);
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
    setFuture([]);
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
    const prior = userRef.current;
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
    const message = applied.lostLife ? lostMessage(puzzle, index, applied.lives) : actionMessage(puzzle, index, applied.cell);
    lostText.current = applied.lostLife ? message : null;
    remember([change, ...extras], taps, message);
    if (applied.lostLife) {
      setLateMark(null);
      setWrongCat((current) => ({ index, token: (current?.token ?? 0) + 1 }));
      if (wrongTimer.current !== null) window.clearTimeout(wrongTimer.current);
      wrongTimer.current = window.setTimeout(() => setWrongCat(null), 950);
      livesRef.current = applied.lives;
      setLives(applied.lives);
      setMistakes((count) => count + 1);
      setShakeIndex(index);
      setShakeToken((token) => token + 1);
    }
    if (applied.cell === "cat" && !applied.lostLife) {
      noticeAha(prior, index);
      setLanded(index);
      if (save.settings.sound) meow(index);
    }
    if (applied.cell === "cat") {
      primeCheerAudio();
      const placed = placedCats(puzzle, userRef.current);
      life.noticeCat(index, placed);
      if (extras.length > 0) life.noticeMarks(extras.map((item) => item.index));
      // The one move that can complete the board.
      if (!applied.lostLife && evaluateBoard(puzzle, placed).solved) finish(true);
    } else if (applied.cell === "mark") {
      life.noticeMarks([index]);
      if (taps === 1) noticeMarkAha(prior, [index], DOUBLE_TAP_MS);
    } else {
      life.touch();
    }
  }

  /** After the tap is drawn, see whether this cat broke through a hard spot (game/aha.ts). */
  function noticeAha(prior: readonly CellUser[], index: number) {
    if (puzzle.solution[Math.floor(index / puzzle.size)] !== index % puzzle.size) return;
    const hinted = hintedSinceCat.current;
    hintedSinceCat.current = false;
    if (hinted) return;
    window.setTimeout(() => {
      if (userRef.current[index] !== "cat") return;
      const found = ahaFor(puzzle, prior, index);
      if (found) showAha(index, found.label);
    }, 0);
  }

  /**
   * After new ×s, see whether one of them was the deduction itself (game/aha.ts). A single tap
   * waits out the double-tap window: a second tap makes it a cat, not an ×.
   */
  function noticeMarkAha(prior: readonly CellUser[], cells: number[], wait = 0) {
    if (hintedSinceCat.current) return;
    window.setTimeout(() => {
      const marked = cells.filter((cell) => userRef.current[cell] === "mark");
      const found = markAhaFor(puzzle, prior, marked, ahaCovered.current);
      if (!found) return;
      for (const cell of found.covers) ahaCovered.current.add(cell);
      showAha(found.cell, found.label);
    }, wait);
  }

  function showAha(index: number, label: string) {
    setAha((current) => ({ index, label, token: (current?.token ?? 0) + 1 }));
    setAhaCount((count) => count + 1);
    if (save.settings.sound) ahaChime();
    setStatus((current) => `${current} ひらめき！`);
    if (ahaTimer.current !== null) window.clearTimeout(ahaTimer.current);
    ahaTimer.current = window.setTimeout(() => setAha(null), 1600);
  }

  function tapCell(index: number, pointer = false) {
    setLateMark(null);
    if (phaseRef.current !== "play" || livesRef.current <= 0) return;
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
    if (pointer && userRef.current[index] === "mark") setLateMark(index);
    const timer = window.setTimeout(() => {
      if (pendingTap.current?.at === now) pendingTap.current = null;
    }, DOUBLE_TAP_MS);
    pendingTap.current = { index, before, at: now, timer };
  }

  /** A press from the keyboard or a screen reader. `taps: 2` places or lifts a cat at once. */
  function keyTap(index: number, taps: 1 | 2) {
    if (taps === 1) {
      tapCell(index);
      return;
    }
    if (phaseRef.current !== "play" || livesRef.current <= 0) return;
    if (puzzle.givens.includes(index)) {
      setStatus("固定ネコは動かせません。");
      return;
    }
    cancelPending();
    settle(index, userRef.current[index] ?? "empty", 2);
  }

  function canPaint(index: number, mode: StrokeMode): boolean {
    if (phaseRef.current !== "play" || puzzle.givens.includes(index)) return false;
    const cell = userRef.current[index] ?? "empty";
    return mode === "erase" ? cell === "mark" : cell !== "cat";
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!boardRef.current || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (livesRef.current <= 0) return;
    if (phaseRef.current !== "play") return;
    const index = cellIndexFromPoint(boardRef.current, event.clientX, event.clientY);
    if (index === null) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* The pointer may already be gone. The gesture still completes on pointerup. */
    }
    life.touch();
    const mode: StrokeMode = (userRef.current[index] ?? "empty") === "mark" ? "erase" : "mark";
    const paintable = canPaint(index, mode);
    drag.current = { pointerId: event.pointerId, origin: index, path: paintable ? [index] : [], paintable, mode };
    setPreviewMode(mode);
    // A lone press on a × must still look like a ×: it may be the first half of a double tap.
    setPreview(paintable && mode === "mark" ? new Set([index]) : new Set());
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId || !current.paintable || !boardRef.current) return;
    const index = cellIndexFromPoint(boardRef.current, event.clientX, event.clientY);
    if (index === null || !canPaint(index, current.mode)) return;
    const found = current.path.indexOf(index);
    if (found === current.path.length - 1) return;
    current.path = found >= 0 ? current.path.slice(0, found + 1) : [...current.path, index];
    setPreview(current.mode === "erase" && current.path.length <= 1 ? new Set() : new Set(current.path));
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
      if (commitStroke) tapCell(current.origin, true);
      return;
    }
    cancelPending();
    if (current.mode === "erase") {
      eraseStroke(current.path);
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
    const prior = userRef.current;
    writeCells(changes);
    for (const change of changes) logPlay(playRef(puzzle), "x", change.index);
    noticeMarkAha(prior, changes.map((change) => change.index));
    life.noticeMarks(changes.map((change) => change.index));
    commit(changes, `${changes.length}マスに×印を付けました。`);
  }

  function eraseStroke(path: number[]) {
    const changes: Change[] = [];
    for (const index of path) {
      if (puzzle.givens.includes(index) || (userRef.current[index] ?? "empty") !== "mark") continue;
      changes.push({ index, prev: "mark", next: "empty" });
    }
    if (changes.length === 0) return;
    writeCells(changes);
    for (const change of changes) logPlay(playRef(puzzle), "e", change.index);
    life.touch();
    commit(changes, `${changes.length}マスの×印を消しました。`);
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    finishDrag(event, true);
  }

  function onPointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    finishDrag(event, false);
  }

  undoRef.current = undo;
  function undo() {
    if (phaseRef.current !== "play") return;
    if (livesRef.current <= 0) {
      setStatus("ゲームオーバーです。");
      return;
    }
    cancelPending();
    setLateMark(null);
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
      // Updaters can run twice (StrictMode): push the same batch only once.
      setFuture((later) => (later.at(-1) === last ? later : [...later, last]));
      return current.slice(0, -1);
    });
  }

  redoRef.current = redo;
  function redo() {
    if (phaseRef.current !== "play") return;
    if (livesRef.current <= 0) {
      setStatus("ゲームオーバーです。");
      return;
    }
    cancelPending();
    setLateMark(null);
    if (future.length > 0) logPlay(playRef(puzzle), "y");
    setFuture((later) => {
      const batch = later.at(-1);
      if (!batch) {
        setStatus("進められる手がありません。");
        return later;
      }
      // The cells as they were before 戻す: no life is lost again, since the move was already played once.
      writeCells(batch);
      ensureTimer();
      setHint(null);
      setStatus("戻した手をもう一度打ちました。");
      setHistory((current) => (current.at(-1) === batch ? current : [...current, batch].slice(-200)));
      return later.slice(0, -1);
    });
  }

  function hint() {
    if (livesRef.current <= 0) {
      setStatus("ゲームオーバーです。");
      return;
    }
    if (phaseRef.current !== "play") {
      setStatus("ボードはクリア済みです。");
      return;
    }
    const data = hintView?.step === 1 ? hintView.data : buildHint(puzzle, userRef.current, { letters: save.settings.regionLetters, near: lastTouched(live.current.history) });
    hintedSinceCat.current = true;
    setContinuedAt(null);
    if (!data) {
      setStatus("正解のネコはすべて配置されています。");
      return;
    }
    const step: 1 | 2 = hintView?.step === 1 || data.kind !== "move" ? 2 : 1;
    if (step === 1 || data.kind !== "move") setHintsUsed((count) => count + 1);
    logPlay(playRef(puzzle), "h", data.targets[0]);
    setProgress((current) => ({ ...current, at: shown }));
    setHint({ data, step });
    if (step === 2) life.noticeHint(data.targets[0]!);
    setStatus(step === 1 ? "ヒント：光っているところを見てみましょう。" : "ヒント：枠のマスを確かめましょう。");
  }

  /**
   * After a game over, play on from the same board: the lives come back, the mistakes stay
   * counted (so the no-mistake bonus is still lost) and nothing on the board is undone.
   * Wiping a long board for three slips is the loss that makes people quit.
   */
  function continueHere() {
    if (livesRef.current > 0) return;
    cancelPending();
    logPlay(playRef(puzzle), "k");
    livesRef.current = STARTING_LIVES;
    setLives(STARTING_LIVES);
    setShakeIndex(null);
    life.touch();
    setStatus("ねこ缶が3つに戻りました。盤面はそのまま続けられます。クリアしてもねこ缶のポイントは付きません。");
    setContinuedAt(rightCatCount(puzzle, placedCats(puzzle, userRef.current)));
  }

  // リセット sits beside 戻す and cannot be undone: on a board with moves on it, it asks first
  // (ResetConfirm). An untouched board has nothing to lose and resets at once.
  const [confirmReset, setConfirmReset] = useState(false);
  function askReset() {
    if (isStartingBoard(puzzle, userRef.current)) {
      reset();
      return;
    }
    cancelPending();
    setConfirmReset(true);
  }

  function reset() {
    cancelPending();
    logPlay(playRef(puzzle), "r");
    const blank = startingBoard(puzzle, markGivens);
    userRef.current = blank;
    livesRef.current = STARTING_LIVES;
    setUser(blank);
    setHistory([]);
    setFuture([]);
    setElapsedMs(0);
    setRunningSince(null);
    setHintsUsed(0);
    setProgress({ count: rightCatCount(puzzle, placedCats(puzzle, blank)), at: 0, longest: 0 });
    setContinuedAt(null);
    setLives(STARTING_LIVES);
    setMistakes(0);
    setAhaCount(0);
    ahaCovered.current = new Set();
    setShakeIndex(null);
    setHint(null);
    setPhase("play");
    life.touch();
    setStatus(puzzle.givens.length > 0 ? "ボードをリセットしました。固定ネコはそのままです。" : "ボードをリセットしました。今回は固定ネコがありません。");
  }

  // もう一度遊ぶ on the clear screen: a fresh board for a cleared puzzle. The clear, its best time
  // and its points stay in the save (recordClear and the daily/random records pay once); the
  // replay only writes a new best time.
  function replay() {
    const latest = loadSave();
    setWasCleared(isCleared(latest, puzzle.id));
    setHadChapterBonus(chapterBonusIn(latest));
    setBestBefore(undefined);
    reset();
    setStatus("もう一度、最初から。クリアの記録はそのまま残ります。");
  }

  const newly = finished && !wasCleared && !offLadder ? opensOnClear(save, puzzle.id) : 0;
  const upcoming = offLadder ? undefined : nextMeta(puzzle.id);
  const toUnlock = finished && !offLadder ? clearsToNextUnlock(save) : null;
  const standing = finished && !offLadder ? chapterStanding(save, puzzle.id) : null;
  const chapterLine =
    standing === null
      ? null
      : standing.left === 0
        ? wasCleared && hadChapterBonus
          ? null
          : (
              <>
                第{chapterNumber(standing.chapter)}章「{CHAPTER_LABEL[standing.chapter]}」をすべてクリアしました！
                {hadChapterBonus ? null : <span className="whitespace-nowrap"> ボーナス +{CHAPTER_CLEAR_BONUS[standing.chapter]}</span>}
              </>
            )
        : standing.left <= CHAPTER_COUNTDOWN
          ? `あと${standing.left}面で、第${chapterNumber(standing.chapter)}章「${CHAPTER_LABEL[standing.chapter]}」をすべてクリアです。`
          : null;
  const upcomingOpen = Boolean(upcoming && (upcoming.step <= openSteps(save, finished ? puzzle.id : null) || isCleared(save, upcoming.id)));
  // Cross-promote today's puzzle only when the clear screen has no nearer goal to show:
  // the next 10 levels are more than 3 clears away and no chapter end is in sight. Not during
  // the first 10 clears, when a new player should keep going up the ladder.
  const dailyPending =
    finished && !offLadder && clearedPuzzleIds(save).size >= DAILY_NUDGE_AFTER && onDaily !== undefined && newly === 0 && !chapterLine && (toUnlock === null || toUnlock > 3) && !save.daily[today]?.clearedAt;
  // The props carry 0 for a board already paid today, so the treats are added only to a first clear.
  const gained = daily ? (finished && daily.points > 0 ? daily.points + treatBonus(mistakes) : 0) : random ? (finished && random.points > 0 ? random.points + treatBonus(mistakes) : 0) : finished && !wasCleared ? awardFor(puzzle, mistakes) : 0;
  const over = lives <= 0;
  const primary = "h-12 rounded-full bg-[#8d5e4a] px-3 text-base font-black text-white";
  const secondary = "flex h-12 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-sm font-black whitespace-nowrap text-[#8d5e4a] ring-1 ring-[#eadfd8]";
  // Between 一覧 and 次へ (the user's order): leave, play this one again, go on.
  const replayButton = (
    <button type="button" data-testid="replay" aria-label="もう一度遊ぶ（クリアの記録は残ります）" className={`${secondary} shrink-0`} onClick={replay}>
      <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
      もう一度
    </button>
  );
  // How long a stall means stuck depends on how hard the next cat is to find from the right cats.
  const rightKey = cats.filter((cell) => puzzle.solution[Math.floor(cell / puzzle.size)] === cell % puzzle.size).sort((a, b) => a - b).join(",");
  const nudgeAfter = useMemo(() => nudgeAfterMs(puzzle, rightKey === "" ? [] : rightKey.split(",").map(Number)), [puzzle, rightKey]);
  // Right after ここから続ける the player has just run out of lives on this board: point at the
  // hint at once, until the next right cat or hint.
  const afterOver = continuedAt !== null && continuedAt === rightCats;
  const stuck = !finished && !over && hintView === null && (afterOver || (runningSince !== null && shown - progress.at > nudgeAfter));
  useEffect(() => {
    if (!stuck) return;
    logPlay(playRef(puzzle), "n");
    setStatus(afterOver ? "ねこ缶が3つに戻りました。迷ったら、ヒントで次の一手を照らせます。" : "行き詰まったら、ヒントで次の一手を照らせます。");
    // afterOver only picks the words when stuck turns on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stuck, puzzle]);
  const currentRating = ratingFor(save, puzzle.id);
  const showClear = finished && !playing;
  // A phone on its side has too little height for the board, the clear card and the dock
  // stacked: the dock moves to the right and the lives row steps aside.
  const shortLandscape = useMatchMedia(SIDE_DOCK_QUERY);
  const sideDock = shortLandscape && showClear;
  // In the side dock (a phone on its side) the buttons stand in a column: full width, not growing.
  // In a row, the main button takes the room left; on a very narrow screen or at large text it
  // drops to a line of its own instead of squeezing its words.
  const grow = sideDock ? "w-full" : "min-w-0 flex-[1_0_6.5rem]";
  // While playing on such a screen, the lives and the 戻す・ヒント・リセット buttons stand in a column
  // on the right, so the board gets the height instead of running below the fold.
  const sideTools = shortLandscape && !showClear;

  // A keyboard or screen-reader player is on a board cell when the game ends. The board is
  // then inert, so move focus to the first thing they can do next.
  const endedFromBoard = useRef(false);
  useEffect(() => {
    // Remember at the moment of the last move: the celebration may take focus before the
    // clear screen shows.
    if (finished || over) endedFromBoard.current = Boolean(boardRef.current?.contains(document.activeElement));
  }, [finished, over]);
  useEffect(() => {
    if (!showClear && !over) return;
    if (!endedFromBoard.current) return;
    const target = over ? "continue" : "next-level";
    const id = window.requestAnimationFrame(() => {
      const button = document.querySelector<HTMLElement>(`[data-testid='${target}']`) ?? document.querySelector<HTMLElement>("[data-testid='to-levels']");
      button?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [showClear, over]);

  // On a short screen (a laptop window, a phone on its side) the board alone could be taller
  // than the window, pushing the 戻す・ヒント buttons below the fold. Narrow the board until it
  // and the controls under it fit, but never below BOARD_MIN_PX: past that, scrolling wins.
  const sectionRef = useRef<HTMLElement>(null);
  const fitRef = useRef<HTMLDivElement>(null);
  const [fitWidth, setFitWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (showClear) return;
    const fit = fitRef.current;
    const section = sectionRef.current;
    if (!fit || !section) return;
    const measure = () => {
      const box = fit.getBoundingClientRect();
      const top = box.top + window.scrollY;
      const below = section.getBoundingClientRect().bottom - box.bottom + PLAY_BOTTOM_PAD_PX;
      const room = Math.floor(window.innerHeight - top - below) - 2;
      // The board is square: its card's width is about its height.
      const natural = fit.parentElement?.clientWidth ?? box.width;
      const next = room >= natural ? null : Math.max(BOARD_MIN_PX, room);
      setFitWidth((current) => (current === next ? current : next));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [showClear, puzzle.id, sideTools]);


  const showChapterGoal = Boolean(chapterLine) && (newly === 0 || standing?.left === 0);
  const showNextUnlock = !offLadder && newly === 0 && toUnlock !== null && !chapterLine && !dailyPending;
  const showLocked = !upcomingOpen && !offLadder;
  const hasNotes = showChapterGoal || newly > 0 || (dailyPending && Boolean(onDaily)) || showNextUnlock || showLocked || Boolean(daily);
  // After the celebration the board gives way to one page about this clear: the result card (a
  // small picture of the solved board, time, points), what the clear opened, and the rating.
  // The buttons stay in the dock at the bottom.
  const resultView = (
    <section data-testid="win-screen" className="mx-auto mt-4 flex w-full max-w-[28rem] flex-col gap-3 pb-3">
      <div data-testid="clear-banner" className="clear-banner rounded-[24px] bg-[#fffdf8] p-4 shadow-[0_10px_28px_rgba(61,48,44,0.10)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <SolvedThumb puzzle={puzzle} user={user} />
          <div className="min-w-[12rem] flex-1">
            <div className="flex items-center gap-1.5">
              <CatFace mood="smile" className="h-11 w-11 shrink-0" sizes="44px" />
              <h2 className="text-3xl font-black leading-none whitespace-nowrap">クリア！</h2>
            </div>
            <p className="mt-2 text-sm font-black text-[#8d5e4a]" data-testid="clear-time">
              クリアタイム {formatTime(shown)}
            </p>
            <BestLine before={bestBefore} now={shown} />
            {ahaCount > 0 ? (
              <p className="mt-0.5 text-xs font-black text-[#96610f]" data-testid="clear-aha">
                ひらめき {ahaCount}回
              </p>
            ) : null}
          </div>
        </div>
        {gained > 0 ? (
          <div className="mt-3 flex items-baseline justify-between border-t border-dashed border-[#eadfd8] pt-2">
            <span className="text-xs font-bold text-[#6f5a52]">ポイント</span>
            <span className="text-3xl font-black text-[#b84f33]" data-testid="awarded-points">
              +{gained}
            </span>
          </div>
        ) : null}
        {gained > 0 && treatsLeft(mistakes) > 0 ? (
          <p data-testid="treat-points" className="mt-1 flex flex-wrap items-center justify-end gap-x-1.5 text-xs font-bold leading-5 text-[#6f5a52]">
            <span aria-hidden="true" className="flex">
              {Array.from({ length: STARTING_LIVES }, (_, index) => (
                <img key={index} src="/treat/neko-can.svg" alt="" draggable={false} className={`h-5 w-5 ${index < treatsLeft(mistakes) ? "" : "opacity-30 grayscale"}`} />
              ))}
            </span>
            <span>
              残ったねこ缶{treatsLeft(mistakes)}つをねこに +{treatBonus(mistakes)}
            </span>
          </p>
        ) : null}
      </div>
      {hasNotes ? (
        <div data-testid="clear-notes" className="flex flex-col gap-1 rounded-[18px] bg-white px-4 py-3 text-center text-[13px] leading-5 font-bold shadow-[0_4px_12px_rgba(120,80,60,0.06)]">
          {showChapterGoal ? (
            <p data-testid="chapter-goal" data-left={standing?.left} className="text-[#23735a]">
              {chapterLine}
            </p>
          ) : null}
          {newly > 0 ? (
            <p data-testid="unlocked-note" className="text-[#23735a]">
              新たに{newly}個のレベルが解放されました。
            </p>
          ) : null}
          {dailyPending && onDaily ? (
            <button type="button" data-testid="daily-nudge" className="mx-auto min-h-8 font-black text-[#b04a30] underline underline-offset-2" onClick={onDaily}>
              今日の1問がまだです。ひと息つきに行く
            </button>
          ) : null}
          {showNextUnlock ? (
            <p data-testid="next-unlock" className="text-[#7a635c]">
              あと{toUnlock}面クリアで、次の10レベルが開きます。
            </p>
          ) : null}
          {showLocked ? (
            <p className="text-[#7a635c]">
              {upcoming ? "次のレベルはまだロックされています。" : "現在遊べるレベルはすべてクリア済みです。"}
            </p>
          ) : null}
          {daily ? (
            <p data-testid="daily-streak" className="text-sm font-black text-[#b04a30]">
              {`連続${daily.streak}日・明日は +${dailyPoints(daily.streak + 1)}`}
            </p>
          ) : null}
        </div>
      ) : null}
      {offLadder ? null : (
        <RatingBar
          value={currentRating?.rating ?? null}
          reasons={currentRating?.reasons ?? []}
          text={currentRating?.text ?? ""}
          onRate={(rating) => saveRating(puzzle.id, { rating, reasons: [] }, shown, mistakes, onRated)}
          onReasons={(reasons) => saveRating(puzzle.id, { reasons }, shown, mistakes, onRated)}
          onText={(text) => saveRating(puzzle.id, { text }, shown, mistakes, onRated)}
        />
      )}
      {daily ? (
        // A return hook at the moment the player has just finished today's puzzle.
        <InstallButton
          label="ホーム画面に置いて、明日もすぐ開く"
          testId="daily-install"
          className="h-11 w-full rounded-full bg-white text-sm font-black text-[#8d5e4a] ring-1 ring-[#eadfd8]"
        />
      ) : null}
      {daily ? <IosInstallHint text="共有ボタンの「ホーム画面に追加」で、明日もすぐ開けます。" /> : null}
    </section>
  );

  const livesRow = (
    <div className={`items-center gap-1.5 rounded-full bg-white shadow-[0_4px_12px_rgba(120,80,60,0.08)] ${sideTools ? "flex flex-col px-1.5 py-2" : `mx-auto mt-2 px-4 py-1.5 ${sideDock ? "hidden" : "flex"}`} ${hintView !== null && !finished && !over && !sideTools ? "opacity-0" : ""}`} data-testid="lives" data-lives={lives}>
      {Array.from({ length: STARTING_LIVES }, (_, index) => {
        const filled = index < lives;
        const dropped = !filled && index === lives && shakeToken > 0;
        return <NekoCan key={index} filled={filled} className={dropped ? "heart-drop" : ""} />;
      })}
    </div>
  );

  return (
    <main
      data-testid="play-screen"
      data-side-dock={sideDock ? "true" : undefined}
      className={`mx-auto flex w-full flex-col px-2 pt-[max(0.35rem,env(safe-area-inset-top))] ${sideDock || sideTools ? "" : "max-w-[560px]"} ${showClear ? "h-dvh" : "min-h-dvh"}`}
      style={sideDock ? { paddingBottom: 8, paddingRight: `calc(${SIDE_DOCK_REM + 0.5}rem + env(safe-area-inset-right))`, paddingLeft: "max(0.5rem, env(safe-area-inset-left))" } : sideTools ? { paddingBottom: 8, paddingRight: `calc(${SIDE_TOOLS_REM + 0.5}rem + env(safe-area-inset-right))`, paddingLeft: "max(0.5rem, env(safe-area-inset-left))" } : { paddingBottom: showClear ? 0 : 12 }}
    >
      <ScreenHeader
        backLabel={backLabel}
        onBack={onBack}
        covered={hintView !== null && !finished && !over}
        right={
          <button
            type="button"
            data-testid="settings"
            aria-label="設定"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#8d5e4a] shadow-[0_4px_12px_rgba(120,80,60,0.1)]"
            onClick={onOpenSettings}
          >
            <Gear className="h-6 w-6" />
          </button>
        }
      >
        <h1 className="leading-none">
          <span className="sr-only">{daily ? "今日の1問" : random ? `ランダム ${random.label}` : levelTitle(puzzle)}</span>
          <span aria-hidden="true" className="block text-xs font-black" data-testid="difficulty-label">
            {daily ? `連続${daily.streak}日目` : random ? random.label : chapterLabel(puzzle)}
          </span>
          {/* レベル 1000 (番外's last) is one digit wider: a step smaller keeps the gear on screen at large text. */}
          <span aria-hidden="true" className={`mt-0.5 block font-black whitespace-nowrap ${!daily && !random && stepOf(puzzle) >= 1000 ? "text-xl" : "text-2xl"}`}>
            {daily ? "今日の1問" : random ? "ランダム" : `レベル ${stepOf(puzzle)}`}
          </span>
        </h1>
      </ScreenHeader>

      {sideTools || showClear ? null : livesRow}

      {showClear ? null : <RuleStrip />}

      {showClear ? (
        // The result scrolls in its own box above the dock, so on a short screen nothing hides under the buttons.
        <div data-testid="result-scroll" className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2">{resultView}</div>
      ) : (
      <section ref={sectionRef} className="mt-5">
          <div ref={boardRef}>
            <div ref={fitRef} className="relative mx-auto w-full" style={fitWidth === null ? undefined : { maxWidth: fitWidth }}>
              <span className="sr-only" data-testid="progress">
                {report.catCount}/{puzzle.size}
              </span>
              <div className="relative rounded-[22px] bg-white px-1.5 pt-2 pb-1.5 shadow-[0_8px_20px_rgba(120,80,60,0.08)]">
                <div className="relative">
                  <div className={over ? "brightness-[0.72] blur-[1.5px]" : undefined}>
                    <Board
                      puzzle={puzzle}
                      user={user}
                      conflicts={conflictSet}
                      hint={hintView ? { targets: hintView.step === 2 ? hintView.data.targets : [], focus: hintView.step === 2 ? hintView.data.focus : hintView.data.lookFocus, becomes: hintView.data.becomes } : null}
                      preview={preview}
                      previewMode={previewMode}
                      moods={moods}
                      cheer={playing ? { smiled, hopping } : null}
                      shakeIndex={shakeIndex}
                      shakeToken={shakeToken}
                      aha={aha}
                      letters={save.settings.regionLetters}
                      onPointerDown={onPointerDown}
                      onPointerMove={onPointerMove}
                      onPointerUp={onPointerUp}
                      onPointerCancel={onPointerCancel}
                      onKeyTap={keyTap}
                      lateMark={lateMark}
                      wrong={wrongCat}
                      landed={landed}
                    />
                  </div>
                  {over ? (
                    <div data-testid="game-over" data-layout-layer className="absolute inset-0 z-10 flex flex-col overflow-y-auto [container-type:size] bg-[#3d302c]/20 p-2">
                      {/* m-auto centers the card, and when it is taller than the board (very large text) the overlay scrolls instead of cutting it. */}
                      <div data-testid="game-over-card" className="clear-banner m-auto w-full max-w-[15rem] shrink-0 rounded-[28px] bg-[#fffdf8] px-4 py-3 text-center shadow-[0_16px_40px_rgba(61,48,44,0.18)]">
                        {/* mb: room for a collar under the chin (placement OVERFLOW). */}
                        <CatFace mood="worry" className="mx-auto mb-2.5 h-16 w-16" sizes="64px" />
                        <h2 className="mt-1 text-2xl font-black leading-none [overflow-wrap:anywhere]">ゲームオーバー</h2>
                        <p className="mt-1.5 text-xs font-bold text-[#8d5e4a]">盤面はそのまま残っています</p>
                        <div className="mt-2.5 grid gap-2">
                          <button type="button" data-testid="continue" className="h-10 rounded-full bg-[#8d5e4a] text-sm font-black text-white" onClick={continueHere}>
                            ここから続ける
                          </button>
                          <button type="button" data-testid="retry" className="h-10 rounded-full bg-white text-sm font-black text-[#8d5e4a] ring-1 ring-[#eadfd8]" onClick={reset}>
                            最初から
                          </button>
                          <button type="button" data-testid="to-levels" className="h-10 rounded-full bg-white text-sm font-black text-[#8d5e4a] ring-1 ring-[#eadfd8]" onClick={onLevels}>
                            レベル一覧へ
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
          <div
              data-testid="play-tools"
              className={sideTools ? "fixed top-0 right-0 bottom-0 z-30 flex flex-col items-center justify-center gap-2" : "mt-3 flex items-start justify-center gap-4 sm:gap-8"}
              style={sideTools ? { width: `calc(${SIDE_TOOLS_REM}rem + env(safe-area-inset-right))`, paddingRight: "env(safe-area-inset-right)" } : undefined}
            >
              {sideTools ? livesRow : null}
              <RoundTool label="戻す" testId="undo" onClick={undo}>
                <Undo2 className="h-6 w-6" />
              </RoundTool>
              <RoundTool label="進む" testId="redo" idle={future.length === 0} onClick={redo}>
                <Redo2 className="h-6 w-6" />
              </RoundTool>
              <RoundTool label="ヒント" testId="hint" toggle pressed={hintView !== null} nudge={stuck} onClick={hint}>
                <Lightbulb className="h-6 w-6" />
              </RoundTool>
              <RoundTool label="リセット" testId="reset" onClick={askReset}>
                <RotateCcw className="h-6 w-6" />
              </RoundTool>
            </div>

          <p data-testid="status" aria-live="polite" data-tone={status === lostText.current && !conflictStatus(report) ? "miss" : undefined} className={`mt-2 text-center text-xs font-bold ${status === lostText.current && !conflictStatus(report) ? "text-[#a33a4d]" : "text-[#8d5e4a]"}`}>
            {conflictStatus(report) ?? status}
          </p>
      </section>
      )}
      {/* Always in the page, so screen readers hear each hint, and the clear, as they come: a live region that
          arrives together with its text is often not read out. */}
      <p className="sr-only" aria-live="polite" data-testid="announce">
        {finished ? status : hintView && !over ? (hintView.step === 1 ? `ヒント。${hintView.data.look} ${HINT_AGAIN}` : `ヒント。${hintView.data.show}`) : ""}
      </p>
      {confirmReset ? (
        <ResetConfirm
          onCancel={() => setConfirmReset(false)}
          onReset={() => {
            setConfirmReset(false);
            reset();
          }}
        />
      ) : null}
      {hintView && !finished && !over ? (
        <HintCard step={hintView.step} text={hintView.step === 1 ? hintView.data.look : hintView.data.show} onClose={putHintAway} />
      ) : null}
      {showClear ? (
        <div
          data-testid="action-dock"
          className={sideDock ? "fixed top-0 right-0 bottom-0 z-40 flex flex-col justify-center overflow-y-auto bg-[#f7f2ef]" : "-mx-2 shrink-0 border-t border-[#efe5de]"}
          style={sideDock ? { width: `calc(${SIDE_DOCK_REM}rem + env(safe-area-inset-right))`, paddingRight: "env(safe-area-inset-right)" } : undefined}
        >
          <div className="mx-auto flex w-full max-w-[560px] flex-col gap-2 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className={sideDock ? "flex flex-col gap-2" : "flex flex-wrap gap-2"}>
              {random ? (
                <>
                  <button
                    type="button"
                    data-testid="clear-to-random"
                    aria-label="ランダムの一覧へ"
                    className={`${secondary} ${random.more ? "shrink-0" : grow}`}
                    onClick={onLevels}
                  >
                    <List className="h-5 w-5" aria-hidden="true" />
                    {random.more ? "一覧" : "ランダムの一覧へ"}
                  </button>
                  {replayButton}
                  {random.more ? (
                    <button type="button" data-testid="random-next" className={`${primary} ${grow}`} onClick={() => onNext("")}>
                      次の問題
                    </button>
                  ) : null}
                </>
              ) : daily ? (
                <>
                  <button type="button" data-testid="clear-to-home" className={`${primary} ${grow}`} onClick={onLevels}>
                    ホームへ
                  </button>
                  {replayButton}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="clear-to-levels"
                    aria-label="レベル一覧へ"
                    className={`${secondary} ${upcomingOpen ? "shrink-0" : grow}`}
                    onClick={onLevels}
                  >
                    <List className="h-5 w-5" aria-hidden="true" />
                    {upcomingOpen ? "一覧" : "レベル一覧へ"}
                  </button>
                  {replayButton}
                  {upcomingOpen && upcoming ? (
                    <button
                      type="button"
                      data-testid="next-level"
                      className={`${primary} ${grow}`}
                      onClick={() => onNext(upcoming.id)}
                    >
                      次へ
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
      {playing ? (
        <ClearCelebration
          elapsed={cheer.elapsed}
          burstAt={marks.burstAt}
          titleAt={marks.titleAt}
          fancy={!offLadder && chapterOf(puzzle.id) === "group"}
          reduced={reduced}
          seed={puzzle.level + cats.length}
          points={gained}
          onSkip={cheer.skip}
        />
      ) : null}
    </main>
  );
}

function RoundTool({
  label,
  testId,
  toggle = false,
  pressed = false,
  nudge = false,
  idle = false,
  onClick,
  children,
}: {
  label: string;
  testId: string;
  /** Only the hint button switches on and off; the others are plain buttons. */
  toggle?: boolean;
  pressed?: boolean;
  nudge?: boolean;
  /** Nothing to do right now (進む with no move taken back). Still focusable, so focus is not lost. */
  idle?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={toggle ? pressed : undefined}
      data-testid={testId}
      data-nudge={nudge ? "true" : undefined}
      aria-disabled={idle ? true : undefined}
      title={label}
      className={`relative flex h-14 w-14 items-center justify-center rounded-full shadow-[0_6px_16px_rgba(120,80,60,0.12)] bg-white text-[#8d5e4a] ${pressed ? "ring-2 ring-[#4bb5b3]" : ""} ${nudge ? "hint-nudge ring-2 ring-[#f2b84b]" : ""} ${idle ? "opacity-40 shadow-none" : ""}`}
      onClick={onClick}
    >
      {children}
    </button>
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
    <div aria-hidden="true" className="grid shrink-0 grid-cols-3 gap-0.5 [forced-color-adjust:none]">
      {cells.map((cell, index) => (
        <span key={index} className="flex h-3.5 w-3.5 items-center justify-center rounded-[3px]" style={{ background: cell === "x" || cell === "cat" ? "#c4a090" : cell }}>
          {cell === "x" ? <span className="text-[9px] leading-none font-black text-[#f2ffff]">×</span> : null}
          {cell === "cat" ? <span className="h-2 w-2 rounded-full bg-[#3d302c]" /> : null}
        </span>
      ))}
    </div>
  );
}

function openingStatus(puzzle: Puzzle, dirty: boolean): string {
  const label = levelTitle(puzzle);
  if (dirty) return `続きから再開します。${label}の準備ができました。`;
  if (puzzle.givens.length > 0) return "固定されたネコから始めましょう。";
  return `${label}を読み込みました。今回は固定ネコがありません。`;
}

function stepOf(puzzle: Puzzle): number {
  return metaById(puzzle.id)?.step || puzzle.level;
}

/** Only the chapter's number while playing: its name says which technique the level needs, which would give the find away. */
function chapterLabel(puzzle: Puzzle): string {
  const chapter = chapterOf(puzzle.id);
  return chapter ? `第${chapterNumber(chapter)}章` : "";
}

function levelTitle(puzzle: Puzzle): string {
  return `レベル ${stepOf(puzzle)}`;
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

/** The cell the player changed last: hints prefer a move near it. */
function lastTouched(history: Change[][]): number | null {
  return history.at(-1)?.at(-1)?.index ?? null;
}

function lastPlacedCat(history: Change[][]): number | null {
  for (let step = history.length - 1; step >= 0; step -= 1) {
    const batch = history[step];
    if (!batch) continue;
    for (let index = batch.length - 1; index >= 0; index -= 1) {
      const step = batch[index];
      if (step?.next === "cat") return step.index;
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
  if (lives <= 0) return `${where}は違いました。ねこ缶がなくなりました。`;
  return `${where}は違いました。ねこ缶が1つ減りました。`;
}

/** What another tab could have changed on this board (time is left out: it ticks on its own). */
function boardSignature(state: { user: readonly CellUser[]; history: readonly Change[][]; lives: number; hintsUsed: number }): string {
  return JSON.stringify([state.user, state.history, state.lives, state.hintsUsed]);
}

function writeRecord(puzzle: Puzzle, state: { user: CellUser[]; history: Change[][]; elapsedMs: number; runningSince: number | null; hintsUsed: number; mistakes: number; lives: number; stall: { since: number; longest: number } }) {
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
      catsTotal: puzzle.size - puzzle.givens.length,
      stall: { since: Math.min(state.stall.since, folded.elapsedMs), longest: Math.min(state.stall.longest, folded.elapsedMs) },
    };
    pruneFinishedHistory(file, puzzle.id);
  });
}

/**
 * Floats over the header, never over the board, so the hint stays in view
 * on short screens where the area under the board is cut off.
 */
// In rem, so a larger browser text size counts as a shorter window: a 800px-tall desktop window
// with text at 200% gets the side dock, as a landscape phone does.
const SIDE_DOCK_QUERY = "(orientation: landscape) and (max-height: 32.5rem)";
const SIDE_DOCK_REM = 21.25;
/** The column of lives and play buttons on a short landscape screen. */
const SIDE_TOOLS_REM = 5.5;

function subscribeMedia(query: string) {
  return (listener: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  };
}

function useMatchMedia(query: string): boolean {
  return useSyncExternalStore(
    useMemo(() => subscribeMedia(query), [query]),
    () => window.matchMedia(query).matches,
    () => false,
  );
}


const HINT_AGAIN = "もう一度ヒントを押すと、答えのマスに枠が付きます。";

function HintCard({ step, text, onClose }: { step: 1 | 2; text: string; onClose: () => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex justify-center px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <button
        type="button"
        data-testid="hint-card"
        data-hint-step={String(step)}
        onClick={onClose}
        className="pointer-events-auto flex w-full max-w-[30rem] items-start gap-2 rounded-2xl bg-[#fff4d6] px-3 py-2 text-left shadow-[0_8px_20px_rgba(120,80,60,0.16)] ring-1 ring-[#f0dca8]"
      >
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#c98a2b]" aria-hidden="true" />
        {/* The visible text is the button's name (WCAG 2.5.3), with what a tap does after it. */}
        <span className="min-w-0 flex-1">
          <span className="sr-only">ヒント。</span>
          <span className="block text-[13px] leading-5 font-bold text-[#6b4a3a]">{text}</span>
          {step === 1 ? <span className="mt-0.5 block text-[11px] leading-4 font-bold text-[#7f5a3f]">{HINT_AGAIN}</span> : null}
          <span className="sr-only">タップか Escape で閉じます。</span>
        </span>
      </button>
    </div>
  );
}

/**
 * The personal best under the clear time: a new record, a tie, or the best to beat. Nothing on a
 * first clear (the time is the best) or today's puzzle. Seconds decide, as the times show them.
 */
function BestLine({ before, now }: { before: number | null | undefined; now: number }) {
  if (before === null || before === undefined) return null;
  const was = Math.floor(before / 1000);
  const is = Math.floor(now / 1000);
  if (is < was) {
    return (
      <p className="mt-0.5 text-xs font-black text-[#b84f33]" data-testid="clear-best" data-best="new">
        自己ベスト更新！<span className="whitespace-nowrap">（前 {formatTime(before)}）</span>
      </p>
    );
  }
  return (
    <p className="mt-0.5 text-xs font-bold text-[#7a635c]" data-testid="clear-best" data-best={is === was ? "tie" : "kept"}>
      {is === was ? "自己ベストに並びました" : `自己ベスト ${formatTime(before)}`}
    </p>
  );
}

/**
 * The board a visit starts from. A solved board whose clear is already recorded starts blank
 * (the clear stays in the save; nothing about it is lost). A solved board with no recorded clear
 * is kept, and `recover` tells the screen to record it once.
 */
function openingRecord(save: SaveFile, puzzle: Puzzle, daily: { points: number } | undefined, random: { points: number } | undefined): { record: GameRecord; recover: boolean } {
  const stored = recordFor(save, puzzle);
  if (!evaluateBoard(puzzle, placedCats(puzzle, stored.user)).solved) return { record: stored, recover: false };
  // 今日の1問 and ランダム pass 0 points once their clear is recorded (App.tsx).
  const recorded = daily ? daily.points === 0 : random ? random.points === 0 : isCleared(save, puzzle.id);
  if (!recorded) return { record: stored, recover: true };
  const { stall: _stall, mistakes: _mistakes, lives: _lives, ...rest } = stored;
  return { record: { ...rest, user: freshUser(puzzle.size), history: [], elapsedMs: 0, timerActive: false, hintsUsed: 0 }, recover: false };
}

/** The solved board, small: each region's color, and a dot where a cat sits. A picture, not a control. */
function SolvedThumb({ puzzle, user }: { puzzle: Puzzle; user: readonly CellUser[] }) {
  const paint = paintFor(puzzle);
  return (
    <div
      role="img"
      aria-label="解いた盤面"
      data-testid="solved-thumb"
      className="grid h-24 w-24 shrink-0 gap-px rounded-xl bg-white p-1 ring-1 ring-[#eadfd8] forced-color-adjust-none"
      style={{ gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))` }}
    >
      {puzzle.regions.map((region, index) => (
        <span key={index} className="flex items-center justify-center rounded-[2px]" style={{ background: paint[region]?.color }}>
          {user[index] === "cat" ? <span className="block h-[55%] w-[55%] rounded-full bg-[#3d302c]" /> : null}
        </span>
      ))}
    </div>
  );
}
