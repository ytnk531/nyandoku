import { useState } from "react";
import { GameScreen } from "./components/GameScreen.tsx";
import { RuleGuide } from "./components/RuleGuide.tsx";
import { puzzleById, puzzlesFor } from "./game/catalog.ts";
import type { Puzzle } from "./game/types.ts";
import { loadSave, updateSave, type SaveFile } from "./storage.ts";

const RULES_KEY = "nyandoku-rules-seen";

export default function App() {
  const [save, setSave] = useState<SaveFile>(() => loadSave());
  const [puzzle, setPuzzle] = useState<Puzzle>(() => initialPuzzle());
  const [resumed, setResumed] = useState(() => Boolean(loadSave().lastPuzzleId));
  const [rulesOpen, setRulesOpen] = useState(() => localStorage.getItem(RULES_KEY) !== "1");

  return (
    <>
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
        onClear={(elapsedMs, hintsUsed) => {
          updateSave((file) => {
            const previous = file.cleared[puzzle.id];
            if (!previous || elapsedMs < previous.elapsedMs) {
              file.cleared[puzzle.id] = { elapsedMs, hintsUsed };
            }
          });
          setSave(loadSave());
        }}
        onRules={() => setRulesOpen(true)}
      />
      <RuleGuide
        open={rulesOpen}
        onClose={() => {
          localStorage.setItem(RULES_KEY, "1");
          setRulesOpen(false);
        }}
      />
    </>
  );
}

function initialPuzzle(): Puzzle {
  const file = loadSave();
  return (file.lastPuzzleId && puzzleById(file.lastPuzzleId)) || puzzlesFor("normal")[0]!;
}
