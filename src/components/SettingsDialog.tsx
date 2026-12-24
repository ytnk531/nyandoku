import type { SaveFile, Settings } from "../storage.ts";
import { PawPrint } from "./CatFace.tsx";
import { InstallButton } from "./InstallButton.tsx";
import { PlayLogTools } from "./PlayLogTools.tsx";
import { SaveTrouble } from "./SaveTrouble.tsx";
import { SaveTools } from "./SaveTools.tsx";
import { SyncSection } from "./SyncSection.tsx";
import { Sheet, SheetTitle } from "./ui/sheet.tsx";
import { useState } from "react";
import { readConsent, STATS_SITE, writeConsent } from "../stats.ts";
import { appVersion } from "../feedback/send.ts";

type SettingsDialogProps = {
  save: SaveFile;
  onSettings: (patch: Partial<Settings>) => void;
  onImport: (raw: string) => Promise<string | null>;
  onMergeImport: (raw: string) => Promise<string | null>;
  onUndoImport: () => Promise<string | null>;
  /** Whether an import is left to take back (several imports in a row stack up). */
  canUndoImport: () => boolean;
  onRules: () => void;
  onClose: () => void;
};

/** A sheet over the current screen, so closing it leaves the player exactly where they were. */
export function SettingsDialog({ save, onSettings, onImport, onMergeImport, onUndoImport, canUndoImport, onRules, onClose }: SettingsDialogProps) {
  return (
    <Sheet onClose={onClose} className="shadow-none">
        <SheetTitle className="text-lg font-black">設定</SheetTitle>
        <button type="button" data-testid="settings-rules" className="mt-3 h-11 w-full rounded-full bg-white text-sm font-black text-[#8d5e4a] ring-1 ring-[#eadfd8]" onClick={onRules}>
          遊び方
        </button>
        <InstallButton />
        <div className="mt-3 grid gap-2">
          <SettingRow label="自動で×" detail="ねこを置くと、置けないマスに×" pressed={save.settings.autoMark} onClick={() => onSettings({ autoMark: !save.settings.autoMark })} />
          <SettingRow
            label="固定ネコのまわりに×"
            detail="始めるときに、固定ネコから置けないとわかるマスに×"
            pressed={save.settings.autoMarkGivens}
            onClick={() => onSettings({ autoMarkGivens: !save.settings.autoMarkGivens })}
          />
          <SettingRow
            label="色に文字を添える"
            detail="色の見分けがつきにくいときに。マスの隅に、色ごとの文字（A〜K）"
            pressed={save.settings.regionLetters}
            onClick={() => onSettings({ regionLetters: !save.settings.regionLetters })}
          />
          <SettingRow label="効果音" detail="ねこを置いたときとクリアしたときの音" pressed={save.settings.sound} onClick={() => onSettings({ sound: !save.settings.sound })} />
          <SettingRow label="振動" detail="クリアしたときの振動" pressed={save.settings.vibrate} onClick={() => onSettings({ vibrate: !save.settings.vibrate })} />
          {STATS_SITE ? <StatsRow /> : null}
        </div>
        <SaveTrouble className="mt-3" />
        <SyncSection />
        <SaveTools json={JSON.stringify(save)} onImport={onImport} onMergeImport={onMergeImport} onUndoImport={onUndoImport} canUndoImport={canUndoImport} />
        <PlayLogTools />
        <button type="button" className="mt-4 h-11 w-full rounded-full bg-[#8d5e4a] text-sm font-black text-white" onClick={onClose}>
          とじる
        </button>
        <p data-testid="app-version" className="mt-2 text-center text-[11px] font-bold text-[#7a635c]">
          版 {appVersion()}
        </p>
        {/* The quiet way into ねこの裏口 (ura.html), 30 other logic puzzles. No label on purpose: it is there to be found. */}
        <a href="/ura.html" data-testid="ura-door" aria-label="ねこの裏口" className="mx-auto mt-1 flex h-11 w-11 items-center justify-center text-[#7a635c]">
          <PawPrint className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
    </Sheet>
  );
}

function SettingRow({ label, detail, pressed, onClick }: { label: string; detail: string; pressed: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={pressed} className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-[#f0e4dc]" onClick={onClick}>
      <span>
        <span className="block text-sm font-black">{label}</span>
        <span className="block text-xs font-bold text-[#7a635c]">{detail}</span>
      </span>
      <span className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-black ${pressed ? "bg-[#e5f6ea] text-[#23735a]" : "bg-[#f3eeeb] text-[#6f5a53]"}`}>{pressed ? "オン" : "オフ"}</span>
    </button>
  );
}


/** Opt-in anonymous counts (src/stats.ts). Shown only when the build has a site to send to. */
function StatsRow() {
  const [on, setOn] = useState(() => readConsent() === "yes");
  return (
    <SettingRow
      label="遊び方の集計に協力"
      detail="レベルの開始・クリア・時間の幅・評価だけを匿名で送る（名前や盤面は送らない）"
      pressed={on}
      onClick={() => {
        writeConsent(on ? "no" : "yes");
        setOn(!on);
      }}
    />
  );
}
