import { useSaveKept } from "../save-health.ts";

/**
 * Tells the player that progress will not outlive this tab, while they can still write it out.
 * Home shows one short line; settings, next to the export, says why.
 */
export function SaveTrouble({ short = false, className = "" }: { short?: boolean; className?: string }) {
  const kept = useSaveKept();
  if (kept) return null;
  return (
    <p role="status" data-testid="save-trouble" className={`rounded-2xl bg-[#fff1d6] px-3 py-1 text-xs leading-5 font-bold text-[#6b4a1f] ring-1 ring-[#efd3a0] ${short ? "text-center" : ""} ${className}`}>
      {short
        ? "この端末に保存できません。設定から書き出せます。"
        : "この端末に進み具合を保存できません。ブラウザがサイトのデータを止めているか、空きがありません。下の「セーブデータを書き出す」で控えを残せます。"}
    </p>
  );
}
