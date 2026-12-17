import type { Honor } from "../game/honors.ts";
import { accessoryById } from "../game/accessories.ts";
import { CatFace } from "./CatFace.tsx";
import { Sheet, SheetTitle } from "./ui/sheet.tsx";

/**
 * Shown once when an honored player gets their gift (src/ranking/honors.ts). Closing it in any way
 * counts as seen. "つけてみる" puts the item on the cat right away.
 */
export function GiftNotice({ honor, onWear, onClose }: { honor: Honor; onWear: () => void; onClose: () => void }) {
  const item = accessoryById(honor.accessory);
  return (
    <Sheet onClose={onClose} data-testid="gift-notice">
      <p className="text-xs font-black tracking-[0.14em] text-[#94621a]">あなたへの贈り物</p>
      <SheetTitle className="mt-1 text-lg font-black">{item?.name ?? "贈り物"}が届きました</SheetTitle>
      <div className="mx-auto mt-2 flex h-32 w-32 items-center justify-center" aria-hidden="true">
        <CatFace mood="smile" className="h-24 w-24" sizes="96px" equipped={{ head: honor.accessory }} />
      </div>
      <p className="text-sm leading-6 font-bold text-[#3d302c]">{honor.reason}</p>
      <p className="mt-1 text-sm leading-6 text-[#7a635c]">
        その記念に、あなただけの{item?.name ?? "飾り"}を贈ります。ランキングでは、名前の横に「{honor.badge}」のしるしが付きます。{item?.name ?? "飾り"}はねこ部屋の「おしゃれ」でいつでも付け外しできます。
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" data-testid="gift-close" className="h-11 rounded-full bg-[#f3eeeb] text-sm font-black" onClick={onClose}>
          とじる
        </button>
        <button type="button" data-testid="gift-wear" className="h-11 rounded-full bg-[#3d302c] text-sm font-black text-white" onClick={onWear}>
          つけてみる
        </button>
      </div>
    </Sheet>
  );
}
