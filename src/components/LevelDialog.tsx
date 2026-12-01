import { useState } from "react";
import { counts, puzzlesFor } from "../game/catalog.ts";
import { generateWithBudget, SPECS } from "../game/generate.ts";
import { DIFFICULTY_LABEL, type Difficulty, type Puzzle } from "../game/types.ts";
import type { SaveFile } from "../storage.ts";
import { Button } from "./ui/button.tsx";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog.tsx";

type LevelDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  save: SaveFile;
  initial: Difficulty;
  currentId?: string;
  onPlay: (puzzle: Puzzle) => void;
};

export function LevelDialog({ open, onOpenChange, save, initial, currentId, onPlay }: LevelDialogProps) {
  const [difficulty, setDifficulty] = useState<Difficulty>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const levels = puzzlesFor(difficulty);
  const total = counts();

  function choose(puzzle: Puzzle) {
    onOpenChange(false);
    onPlay(puzzle);
  }

  function randomize() {
    setError("");
    setBusy(true);
    window.setTimeout(() => {
      const puzzle = generateWithBudget(SPECS[difficulty], 1600);
      setBusy(false);
      if (!puzzle) {
        setError("うまく作れませんでした。もう一度どうぞ。");
        return;
      }
      choose(puzzle);
    }, 40);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError("");
        onOpenChange(next);
        if (next) setDifficulty(initial);
      }}
    >
      <DialogContent>
        <DialogTitle>レベル</DialogTitle>
        <DialogDescription>
          {DIFFICULTY_LABEL[difficulty]}は {total[difficulty]} 問。好きなところから遊べます。
        </DialogDescription>
        <div className="mt-4 grid grid-cols-3 gap-2" role="tablist" aria-label="難易度">
          {(["normal", "hard", "ultra"] as const).map((item) => (
            <Button
              key={item}
              variant={item === difficulty ? "default" : "outline"}
              aria-pressed={item === difficulty}
              onClick={() => setDifficulty(item)}
            >
              {DIFFICULTY_LABEL[item]}
            </Button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2">
          {levels.map((puzzle) => {
            const cleared = Boolean(save.cleared[puzzle.id]);
            const current = puzzle.id === currentId;
            return (
              <button
                key={puzzle.id}
                type="button"
                data-testid={`level-${puzzle.id}`}
                aria-pressed={current}
                aria-label={`レベル ${puzzle.level}${cleared ? "、クリア済み" : ""}`}
                className={[
                  "flex h-12 flex-col items-center justify-center rounded-2xl text-sm font-bold",
                  current ? "bg-[#3a2a24] text-white" : "bg-[#fff6ee] text-[#3a2a24]",
                ].join(" ")}
                onClick={() => choose(puzzle)}
              >
                <span>{puzzle.level}</span>
                {cleared ? <span className="text-[10px] text-[#2f8f86]">クリア</span> : null}
              </button>
            );
          })}
        </div>
        {error ? <p className="mt-3 text-sm text-[#d4534a]">{error}</p> : null}
        <Button className="mt-4 w-full" size="touch" variant="sea" disabled={busy} onClick={randomize}>
          {busy ? "問題を作っています…" : "この難易度でランダム"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
