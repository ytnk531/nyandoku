import { Sheet, SheetTitle } from "./ui/sheet.tsx";

/** Asked before リセット clears a board with moves on it: that cannot be taken back. Escape and back count as やめる. */
export function ResetConfirm({ onReset, onCancel }: { onReset: () => void; onCancel: () => void }) {
  return (
    <Sheet onClose={onCancel} data-testid="reset-confirm">
      <SheetTitle className="text-lg font-black text-[#3d302c]">盤面をリセットしますか？</SheetTitle>
      <p className="mt-2 text-sm leading-6 font-bold text-[#7a635c]">置いたネコと×がすべて消え、時間と煮干しも最初に戻ります。戻すでは取り消せません。</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" data-testid="reset-cancel" className="h-11 rounded-full bg-white text-sm font-black text-[#6b4f45] ring-1 ring-[#eadfd8]" onClick={onCancel}>
          やめる
        </button>
        <button type="button" data-testid="reset-confirm-yes" className="h-11 rounded-full bg-[#b84f33] text-sm font-black text-white" onClick={onReset}>
          リセットする
        </button>
      </div>
    </Sheet>
  );
}
