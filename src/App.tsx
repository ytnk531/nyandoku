import { useEffect, useState } from "react";
import { GameScreen } from "./components/GameScreen.tsx";
import { RuleGuide } from "./components/RuleGuide.tsx";
import { CATALOG, loadPack, metasFor } from "./game/catalog.ts";
import type { Puzzle } from "./game/types.ts";
import { loadSave, updateSave, type SaveFile } from "./storage.ts";

const RULES_KEY = "nyandoku-rules-seen";

export default function App() {
  const [save, setSave] = useState<SaveFile>(() => loadSave());
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [resumed, setResumed] = useState(() => Boolean(loadSave().lastPuzzleId));
  const [rulesOpen, setRulesOpen] = useState(() => localStorage.getItem(RULES_KEY) !== "1");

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

  if (!puzzle) {
    return <main className="px-6 py-16 text-center text-sm font-bold text-[#7a635c]">問題を読み込んでいます。</main>;
  }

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

