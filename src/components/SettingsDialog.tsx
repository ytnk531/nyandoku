import type { SaveFile, Settings } from "../storage.ts";
import { PlayLogTools } from "./PlayLogTools.tsx";
import { SaveTools } from "./SaveTools.tsx";

type SettingsDialogProps = {
  save: SaveFile;
  onSettings: (patch: Partial<Settings>) => void;
  onImport: (raw: string) => Promise<string | null>;
  onRules: () => void;
  onClose: () => void;
};

/** A sheet over the current screen, so closing it leaves the player exactly where they were. */
export function SettingsDialog({ save, onSettings, onImport, onRules, onClose }: SettingsDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#3d302c]/35 p-3 sm:items-center">
      <div role="dialog" aria-modal="true" aria-labelledby="settings-title" className="max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-[28px] bg-[#fff7f4] p-4">
        <h2 id="settings-title" className="text-lg font-black">
          設定
        </h2>
        <button type="button" data-testid="settings-rules" className="mt-3 h-11 w-full rounded-full bg-white text-sm font-black text-[#8d5e4a] ring-1 ring-[#eadfd8]" onClick={onRules}>
          遊び方
        </button>
        <div className="mt-3 grid gap-2">
          <SettingRow label="自動で×" detail="ねこを置くと、置けないマスに×" pressed={save.settings.autoMark} onClick={() => onSettings({ autoMark: !save.settings.autoMark })} />
          <SettingRow
            label="固定ネコのまわりに×"
            detail="始めるときに、固定ネコから置けないとわかるマスに×"
            pressed={save.settings.autoMarkGivens}
            onClick={() => onSettings({ autoMarkGivens: !save.settings.autoMarkGivens })}
          />
          <SettingRow label="効果音" detail="クリアしたときの音" pressed={save.settings.sound} onClick={() => onSettings({ sound: !save.settings.sound })} />
          <SettingRow label="振動" detail="クリアしたときの振動" pressed={save.settings.vibrate} onClick={() => onSettings({ vibrate: !save.settings.vibrate })} />
        </div>
        <SaveTools json={JSON.stringify(save)} onImport={onImport} />
        <PlayLogTools />
        <button type="button" className="mt-4 h-11 w-full rounded-full bg-[#8d5e4a] text-sm font-black text-white" onClick={onClose}>
          とじる
        </button>
      </div>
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

