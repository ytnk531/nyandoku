import { useCallback, useState } from "react";
import { nextPuzzle } from "./game/catalog.ts";
import type { Puzzle } from "./game/types.ts";
import { loadSave, resetStoredGame, updateSave, type SaveFile } from "./storage.ts";
import { GameScreen } from "./components/GameScreen.tsx";
import { RulesDialog } from "./components/RulesDialog.tsx";
import { SettingsDialog } from "./components/SettingsDialog.tsx";
import { StartScreen } from "./components/StartScreen.tsx";
import { WinScreen } from "./components/WinScreen.tsx";

type Route =
  | { name: "start" }
  | { name: "play"; puzzle: Puzzle }
  | { name: "win"; puzzle: Puzzle; elapsedMs: number; hintsUsed: number };

export default function App() {
  const [save, setSave] = useState<SaveFile>(() => loadSave());
  const [route, setRoute] = useState<Route>({ name: "start" });
  const [rulesOpen, setRulesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const refresh = useCallback(() => {
    const next = loadSave();
    setSave(next);
    return next;
  }, []);

  const handleWin = useCallback((puzzle: Puzzle, elapsedMs: number, hintsUsed: number) => {
    updateSave((file) => {
      const previous = file.cleared[puzzle.id];
      if (!previous || elapsedMs < previous.elapsedMs) {
        file.cleared[puzzle.id] = { elapsedMs, hintsUsed };
      }
    });
    refresh();
    setRoute({ name: "win", puzzle, elapsedMs, hintsUsed });
  }, [refresh]);

  return (
    <>
      {route.name === "start" ? (
        <StartScreen
          save={save}
          onPlay={(puzzle) => setRoute({ name: "play", puzzle })}
          onRules={() => setRulesOpen(true)}
          onSettings={() => setSettingsOpen(true)}
        />
      ) : null}
      {route.name === "play" ? (
        <GameScreen
          key={route.puzzle.id}
          puzzle={route.puzzle}
          save={save}
          onWin={(elapsedMs, hintsUsed) => handleWin(route.puzzle, elapsedMs, hintsUsed)}
          onHome={() => {
            refresh();
            setRoute({ name: "start" });
          }}
          onRules={() => setRulesOpen(true)}
          onPlay={(puzzle) => {
            refresh();
            setRoute({ name: "play", puzzle });
          }}
        />
      ) : null}
      {route.name === "win" ? (
        <WinScreen
          puzzle={route.puzzle}
          elapsedMs={route.elapsedMs}
          hintsUsed={route.hintsUsed}
          hasNext={Boolean(nextPuzzle(route.puzzle))}
          onNext={() => {
            const puzzle = nextPuzzle(route.puzzle);
            if (!puzzle) return;
            setRoute({ name: "play", puzzle });
          }}
          onRetry={() => {
            resetStoredGame(route.puzzle);
            refresh();
            setRoute({ name: "play", puzzle: route.puzzle });
          }}
          onHome={() => {
            refresh();
            setRoute({ name: "start" });
          }}
        />
      ) : null}
      <RulesDialog open={rulesOpen} onOpenChange={setRulesOpen} />
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        settings={save.settings}
        onChange={(settings) => {
          const next = updateSave((file) => {
            file.settings = settings;
          });
          setSave(next);
        }}
      />
    </>
  );
}
