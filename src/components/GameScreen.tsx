import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { nextGuidance } from "../game/deduce.ts";
import { cellIndexFromPoint } from "../game/hit.ts";
import { defaultCoach, describeReport, evaluateBoard, formatTime, placedCats, shadedCells } from "../game/rules.ts";
import { DIFFICULTY_LABEL, type CellUser, type Puzzle } from "../game/types.ts";
import { freshUser, recordFor, updateSave, type Change, type GameRecord, type SaveFile } from "../storage.ts";
import { Board } from "./Board.tsx";
import { LevelDialog } from "./LevelDialog.tsx";
import { Button } from "./ui/button.tsx";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog.tsx";

type Mode = "mark" | "cat";

type GameScreenProps = {
  puzzle: Puzzle;
  save: SaveFile;
  onWin: (elapsedMs: number, hintsUsed: number) => void;
  onHome: () => void;
  onRules: () => void;
  onPlay: (puzzle: Puzzle) => void;
};

type Drag = {
  pointerId: number;
  index: number;
  mode: Mode;
  moved: boolean;
  changes: Change[];
};

export function GameScreen({ puzzle, save, onWin, onHome, onRules, onPlay }: GameScreenProps) {
  const initial = recordFor(save, puzzle);
  const [user, setUser] = useState<CellUser[]>(initial.user);
  const [history, setHistory] = useState<Change[][]>(initial.history);
  const [elapsedMs, setElapsedMs] = useState(initial.elapsedMs);
  const [runningSince, setRunningSince] = useState<number | null>(() => (initial.timerActive ? Date.now() : null));
  const [now, setNow] = useState(() => Date.now());
  const [hintsUsed, setHintsUsed] = useState(initial.hintsUsed);
  const [mode, setMode] = useState<Mode>("mark");
  const [hintIndex, setHintIndex] = useState<number | null>(null);
  const [coach, setCoach] = useState(defaultCoach(puzzle));
  const [coachTone, setCoachTone] = useState<"plain" | "hint" | "bad">("plain");
  const [levelsOpen, setLevelsOpen] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [checkLines, setCheckLines] = useState<string[]>([]);
  const boardShell = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const userRef = useRef(user);
  const won = useRef(false);

  const shown = elapsedMs + (runningSince ? Math.max(0, now - runningSince) : 0);
  const cats = placedCats(puzzle, user);
  const report = evaluateBoard(puzzle, cats);
  const shade = shadedCells(puzzle, cats);
  const conflictSet = new Set(save.settings.conflicts ? report.conflictCells : []);

  const live = useRef({ user, history, elapsedMs, runningSince, hintsUsed });

  useEffect(() => {
    userRef.current = user;
    live.current = { user, history, elapsedMs, runningSince, hintsUsed };
  });

  useEffect(() => {
    if (!runningSince) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [runningSince]);

  useEffect(() => {
    const persist = () => {
      writeRecord(puzzle, live.current);
    };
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
    onWin(frozen, live.current.hintsUsed);
  }, [onWin, report.solved]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "z" || event.key === "Z") undo();
      if (event.key === "h" || event.key === "H") hint();
      if (event.key === "x" || event.key === "X") setMode("mark");
      if (event.key === "c" || event.key === "C") setMode("cat");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function ensureTimer() {
    setRunningSince((current) => current ?? Date.now());
  }

  function applyChange(index: number, next: CellUser) {
    if (puzzle.givens.includes(index)) return;
    const prev = userRef.current[index] ?? "empty";
    if (prev === next) return;
    const nextUser = userRef.current.slice();
    nextUser[index] = next;
    userRef.current = nextUser;
    setUser(nextUser);
    setHistory((items) => [...items, [{ index, prev, next }]].slice(-200));
    ensureTimer();
    if (next === "cat" && save.settings.vibrate) vibrate();
    if (hintIndex === index) setHintIndex(null);
  }

  function paintMark(index: number) {
    const current = drag.current;
    if (!current || puzzle.givens.includes(index)) return;
    if (current.changes.some((change) => change.index === index)) return;
    const prev = userRef.current[index] ?? "empty";
    if (prev === "mark") return;
    const nextUser = userRef.current.slice();
    nextUser[index] = "mark";
    userRef.current = nextUser;
    current.changes.push({ index, prev, next: "mark" });
    setUser(nextUser);
  }

  function finishDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    if (!current.moved) {
      if (puzzle.givens.includes(current.index)) return;
      const prev = userRef.current[current.index] ?? "empty";
      const next = nextMark(prev, current.mode);
      applyChange(current.index, next);
      return;
    }
    if (current.changes.length === 0) return;
    setHistory((items) => [...items, current.changes].slice(-200));
    ensureTimer();
    if (current.changes.some((change) => change.index === hintIndex)) setHintIndex(null);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const board = event.currentTarget;
    const index = cellIndexFromPoint(board, event.clientX, event.clientY);
    if (index == null) return;
    board.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, index, mode, moved: false, changes: [] };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    const board = boardShell.current?.querySelector("[data-testid='board']");
    if (!current || current.pointerId !== event.pointerId || !(board instanceof HTMLElement)) return;
    if (current.mode !== "mark") return;
    const index = cellIndexFromPoint(board, event.clientX, event.clientY);
    if (index == null || index === current.index && !current.moved) return;
    current.moved = true;
    paintMark(current.index);
    paintMark(index);
  }

  function undo() {
    setHistory((items) => {
      const entry = items[items.length - 1];
      if (!entry) return items;
      setUser((prev) => {
        const next = prev.slice();
        for (const change of [...entry].reverse()) next[change.index] = change.prev;
        userRef.current = next;
        return next;
      });
      setCoach("1手戻しました。");
      setCoachTone("plain");
      return items.slice(0, -1);
    });
  }

  function hint() {
    const step = nextGuidance(puzzle, userRef.current);
    if (!step) {
      setHintIndex(null);
      setCoach("まだ照らすマスがありません。小さいエリアの数を、もう一度数えてみましょう。");
      setCoachTone("hint");
      return;
    }
    setHintIndex(step.index);
    setHintsUsed((count) => count + 1);
    setCoach(step.reason);
    setCoachTone(step.kind === "cat" ? "hint" : "plain");
  }

  function check() {
    if (report.solved) return;
    setCheckLines(describeReport(puzzle, report));
    setCheckOpen(true);
    if (report.conflictCells.length > 0) {
      setCoach(describeReport(puzzle, report)[0] ?? "ぶつかりがあります。");
      setCoachTone("bad");
    }
  }

  function resetBoard() {
    const blank = freshUser(puzzle.size);
    userRef.current = blank;
    setUser(blank);
    setHistory([]);
    setElapsedMs(0);
    setRunningSince(null);
    setHintsUsed(0);
    setHintIndex(null);
    setCoach(defaultCoach(puzzle));
    setCoachTone("plain");
    setResetOpen(false);
  }

  const toneClass =
    coachTone === "bad" ? "text-[#d4534a] ring-[#f3c7c2]" : coachTone === "hint" ? "text-[#9a4e38] ring-[#f0c7b8]" : "text-[#5c463f] ring-[#f0ddd2]";

  return (
    <main className="mx-auto grid h-dvh w-full max-w-[480px] min-w-0 grid-rows-[auto_auto_minmax(0,1fr)_auto_auto] overflow-hidden px-3 pt-[max(0.4rem,env(safe-area-inset-top))] pb-[max(0.6rem,env(safe-area-inset-bottom))]">
      <header className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          data-testid="home"
          aria-label="ホームへ戻る"
          onClick={() => {
            writeRecord(puzzle, live.current);
            onHome();
          }}
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[#8a6b60]">{DIFFICULTY_LABEL[puzzle.difficulty]}</p>
          <h1 className="truncate text-lg leading-tight font-bold">{puzzle.level > 0 ? `レベル ${puzzle.level}` : "ランダム"}</h1>
        </div>
        <button type="button" className="h-11 rounded-full px-2 text-left" data-testid="level-open" onClick={() => setLevelsOpen(true)}>
          <span className="block text-xs font-bold text-[#8a6b60]">レベル</span>
          <span data-testid="cat-count" className="block text-sm font-bold">
            ねこ {report.catCount}/{puzzle.size}
          </span>
        </button>
        <p data-testid="timer" className="min-w-12 text-right text-lg font-bold tabular-nums">
          {formatTime(shown)}
        </p>
        <Button variant="outline" size="icon" aria-label="ルール" onClick={onRules}>
          ?
        </Button>
      </header>

      <p data-testid="coach" role="status" className={`mt-2 line-clamp-2 min-h-11 rounded-2xl bg-white px-3 py-2 text-center text-sm leading-5 ring-1 ${toneClass}`}>
        {coach}
      </p>

      <div ref={boardShell} className="min-h-0 min-w-0">
        <Board
          puzzle={puzzle}
          user={user}
          shade={shade}
          conflicts={conflictSet}
          hintIndex={hintIndex}
          showShade={save.settings.shade}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishDrag}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button
          data-testid="mode-mark"
          size="touch"
          variant={mode === "mark" ? "default" : "outline"}
          aria-pressed={mode === "mark"}
          onClick={() => setMode("mark")}
        >
          × を付ける
        </Button>
        <Button
          data-testid="mode-cat"
          size="touch"
          variant={mode === "cat" ? "sea" : "outline"}
          aria-pressed={mode === "cat"}
          onClick={() => setMode("cat")}
        >
          ねこを置く
        </Button>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-2">
        <Button data-testid="hint" variant="outline" className="h-12 px-1 text-sm" onClick={hint}>
          ヒント
        </Button>
        <Button data-testid="undo" variant="outline" className="h-12 px-1 text-sm" disabled={history.length === 0} onClick={undo}>
          戻す
        </Button>
        <Button data-testid="check" variant="outline" className="h-12 px-1 text-sm" onClick={check}>
          チェック
        </Button>
        <Button data-testid="reset" variant="outline" className="h-12 px-1 text-sm" onClick={() => setResetOpen(true)}>
          やり直す
        </Button>
      </div>

      <LevelDialog
        key={levelsOpen ? puzzle.id : "closed"}
        open={levelsOpen}
        onOpenChange={setLevelsOpen}
        save={save}
        initial={puzzle.difficulty}
        currentId={puzzle.id}
        onPlay={onPlay}
      />

      <Dialog open={checkOpen} onOpenChange={setCheckOpen}>
        <DialogContent>
          <DialogTitle>チェック</DialogTitle>
          <DialogDescription>いまのねこと、4つのルールを比べました。</DialogDescription>
          <ul className="mt-4 grid gap-2 text-sm leading-6">
            {checkLines.map((line, index) => (
              <li key={`${index}-${line}`}>{line}</li>
            ))}
          </ul>
          <Button className="mt-4 w-full" size="touch" onClick={() => setCheckOpen(false)}>
            わかった
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent>
          <DialogTitle>やり直す</DialogTitle>
          <DialogDescription>メモとねこを消し、タイマーも最初に戻します。おやすみ中のねこはそのままです。</DialogDescription>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="outline" size="touch" onClick={() => setResetOpen(false)}>
              やめる
            </Button>
            <Button size="touch" data-testid="confirm-reset" onClick={resetBoard}>
              やり直す
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function nextMark(prev: CellUser, mode: Mode): CellUser {
  if (mode === "mark") return prev === "mark" ? "empty" : "mark";
  return prev === "cat" ? "empty" : "cat";
}

function fold(state: { elapsedMs: number; runningSince: number | null }): { elapsedMs: number; timerActive: boolean } {
  const extra = state.runningSince ? Math.max(0, Date.now() - state.runningSince) : 0;
  return { elapsedMs: state.elapsedMs + extra, timerActive: state.runningSince != null };
}

function writeRecord(
  puzzle: Puzzle,
  state: {
    user: CellUser[];
    history: Change[][];
    elapsedMs: number;
    runningSince: number | null;
    hintsUsed: number;
  },
): void {
  const folded = fold(state);
  updateSave((save) => {
    const record: GameRecord = {
      puzzleId: puzzle.id,
      custom: puzzle.id.startsWith("random-") ? puzzle : undefined,
      user: state.user,
      history: state.history,
      elapsedMs: folded.elapsedMs,
      timerActive: folded.timerActive,
      hintsUsed: state.hintsUsed,
    };
    save.games[puzzle.id] = record;
    save.lastPuzzleId = puzzle.id;
  });
}

function vibrate() {
  try {
    navigator.vibrate?.(12);
  } catch {
    /* Some browsers throw if vibration is blocked. */
  }
}
