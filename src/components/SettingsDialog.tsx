import type { Settings } from "../storage.ts";
import { Button } from "./ui/button.tsx";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog.tsx";

type SettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Settings;
  onChange: (settings: Settings) => void;
};

const ITEMS: { key: keyof Settings; label: string; detail: string }[] = [
  { key: "shade", label: "置けないマスをうすくする", detail: "置いたねこの行・列・色・周囲を、点で示します。" },
  { key: "conflicts", label: "ぶつかりを赤く示す", detail: "同じ行や斜めに触れたねこを、その場で知らせます。" },
  { key: "vibrate", label: "ねこを置いたら振動", detail: "対応している端末だけ、短く振動します。" },
];

export function SettingsDialog({ open, onOpenChange, settings, onChange }: SettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>設定</DialogTitle>
        <DialogDescription>遊び方はそのままに、盤面の助けを切り替えられます。</DialogDescription>
        <div className="mt-4 grid gap-2">
          {ITEMS.map((item) => {
            const on = settings[item.key];
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={on}
                className="rounded-2xl bg-[#fff6ee] px-4 py-3 text-left"
                onClick={() => onChange({ ...settings, [item.key]: !on })}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="font-bold">{item.label}</span>
                  <span className={on ? "text-[#2f8f86]" : "text-[#8a6b60]"}>{on ? "オン" : "オフ"}</span>
                </span>
                <span className="mt-1 block text-sm leading-5 text-[#8a6b60]">{item.detail}</span>
              </button>
            );
          })}
        </div>
        <Button className="mt-4 w-full" size="touch" onClick={() => onOpenChange(false)}>
          とじる
        </Button>
      </DialogContent>
    </Dialog>
  );
}
