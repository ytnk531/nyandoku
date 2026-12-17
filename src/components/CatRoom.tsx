import { Sheet, SheetTitle } from "./ui/sheet.tsx";
import { useState } from "react";
import { ACCESSORIES, accessorySrc, isExclusive, type AccessorySlot } from "../game/accessories.ts";
import { CATS } from "../game/avatars.ts";
import { CatFace, PawPrint } from "./CatFace.tsx";
import type { SaveFile } from "../storage.ts";

type CatRoomProps = {
  save: SaveFile;
  onClose: () => void;
  onBuyCat: (id: string) => boolean;
  onSelectCat: (id: string) => void;
  onBuyItem: (id: string) => boolean;
  onToggleItem: (id: string) => void;
};

type Pending = { kind: "cat" | "item"; id: string; name: string; price: number };

const SLOT_LABEL: Record<AccessorySlot, string> = { head: "あたま", face: "かお", neck: "くび" };

export function CatRoom({ save, onClose, onBuyCat, onSelectCat, onBuyItem, onToggleItem }: CatRoomProps) {
  const [tab, setTab] = useState<"cats" | "style">("cats");
  const [pending, setPending] = useState<Pending | null>(null);
  const points = save.wallet.points;
  // Tapping an item you don't have yet puts it on the preview cat, so you see it before spending points.
  const trying = pending?.kind === "item" ? (ACCESSORIES.find((item) => item.id === pending.id) ?? null) : null;

  function ask(next: Pending) {
    setPending(next);
  }

  // The confirm's buttons go away with it: put focus back on the cat or item it was about.
  function dismiss() {
    if (!pending) return;
    const target = `${pending.kind === "cat" ? "avatar" : "item"}-${pending.id}`;
    setPending(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid="${target}"]`)?.focus());
  }

  function confirm() {
    if (!pending) return;
    const bought = pending.kind === "cat" ? onBuyCat(pending.id) : onBuyItem(pending.id);
    if (bought) dismiss();
  }

  return (
    <Sheet
      onClose={onClose}
      data-testid="cat-room"
      overlayClassName="block bg-transparent p-0"
      className="fixed inset-0 flex h-dvh max-w-none flex-col overflow-hidden rounded-none bg-[#fff6f2] px-[max(0.75rem,calc((100%-560px)/2))] pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-none"
    >
      <div className="flex items-center gap-2">
        <SheetTitle className="text-lg font-black">ねこ部屋</SheetTitle>
        <p className="flex items-center gap-1 rounded-full bg-white px-2 py-1 text-xs font-black" data-testid="room-points">
          <PawPrint className="h-4 w-4 text-[#e07a5f]" />
          {points}
        </p>
        <button type="button" data-testid="cat-room-close" className="ml-auto h-9 rounded-full bg-[#3d302c] px-4 text-xs font-black text-white" onClick={onClose}>
          とじる
        </button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" data-testid="tab-cats" aria-pressed={tab === "cats"} className={tabClass(tab === "cats")} onClick={() => setTab("cats")}>
          ねこ
        </button>
        <button type="button" data-testid="tab-style" aria-pressed={tab === "style"} className={tabClass(tab === "style")} onClick={() => setTab("style")}>
          おしゃれ
        </button>
      </div>
      {/* The list scrolls; the confirm below takes its own room instead of covering the list. */}
      <div data-testid="room-list" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
      {tab === "cats" ? (
        <div data-testid="cat-grid" className="mt-3 grid grid-cols-4 gap-2">
          {CATS.map((cat) => {
            const owned = save.avatars.owned.includes(cat.id);
            const selected = save.avatars.selected === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`avatar-${cat.id}`}
                data-owned={owned ? "true" : "false"}
                data-selected={selected ? "true" : "false"}
                className={`flex flex-col items-center rounded-2xl bg-white px-1 py-1.5 ring-1 ${selected ? "ring-[#3d302c]" : "ring-[#f0e4dc]"}`}
                onClick={() => {
                  if (owned) {
                    onSelectCat(cat.id);
                    setPending(null);
                    return;
                  }
                  ask({ kind: "cat", id: cat.id, name: cat.name, price: cat.price });
                }}
              >
                <img src={portrait(cat.id)} alt="" className={`h-12 w-12 object-contain ${owned ? "" : "brightness-0 opacity-70"}`} />
                <span className="mt-0.5 text-[10px] font-black leading-tight">{cat.name}</span>
                <span className="text-[10px] font-bold text-[#7a635c]">{owned ? (selected ? "使用中" : "所持") : cat.price}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="mt-3">
          {/* Hats rise above the ears and collars hang under the chin (placement OVERFLOW): leave that room, never clip it. */}
          <div data-testid="style-preview" data-trying={trying?.id} className="mx-auto flex h-36 w-36 items-center justify-center">
            <CatFace className="h-28 w-28" sizes="112px" equipped={trying ? { ...save.accessories.equipped, [trying.slot]: trying.id } : undefined} />
          </div>
          <div data-testid="item-grid" className="mt-2 grid grid-cols-5 gap-1.5">
            {/* Given items (金の王冠) are not for sale: only a player who has one sees it here. */}
            {ACCESSORIES.filter((item) => !isExclusive(item.id) || save.accessories.owned.includes(item.id)).map((item) => {
              const owned = save.accessories.owned.includes(item.id);
              const equipped = save.accessories.equipped[item.slot] === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`item-${item.id}`}
                  data-owned={owned ? "true" : "false"}
                  data-equipped={equipped ? "true" : "false"}
                  className={`flex flex-col items-center rounded-xl bg-white px-0.5 py-1 ring-1 ${equipped ? "ring-[#3d302c]" : "ring-[#f0e4dc]"}`}
                  onClick={() => {
                    if (owned) {
                      onToggleItem(item.id);
                      setPending(null);
                      return;
                    }
                    ask({ kind: "item", id: item.id, name: item.name, price: item.price });
                  }}
                >
                  <img src={accessorySrc(item.id)} alt="" className="h-9 w-full max-w-12 object-contain" />
                  <span className="text-[9px] font-bold text-[#6f5a53]">{SLOT_LABEL[item.slot]}</span>
                  <span className="text-[10px] font-black leading-tight">{owned ? (equipped ? "装備" : item.name) : item.price}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      </div>
      {pending ? (
        <div data-testid="avatar-confirm" className="mt-2 shrink-0 rounded-3xl bg-white p-3 shadow-[0_8px_24px_rgba(61,48,44,0.12)] ring-1 ring-[#f0e4dc]">
          {pending.kind === "item" ? <p className="mb-1 text-xs font-bold text-[#6f5a53]">上のねこで試着中です。</p> : null}
          {points >= pending.price ? (
            <p className="text-sm font-black">{pending.name}を {pending.price} にくきゅうで解放します。</p>
          ) : (
            <p className="text-sm font-black">
              {pending.name}は {pending.price} にくきゅうです。あと {pending.price - points} たりません。
            </p>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" data-testid="avatar-cancel" className="h-10 rounded-full bg-[#f3eeeb] text-sm font-black" onClick={dismiss}>
              やめる
            </button>
            <button type="button" data-testid="avatar-buy" disabled={points < pending.price} className="h-10 rounded-full bg-[#3d302c] text-sm font-black text-white disabled:opacity-40" onClick={confirm}>
              解放する
            </button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}

function tabClass(active: boolean): string {
  return `h-9 rounded-full text-sm font-black ${active ? "bg-[#3d302c] text-white" : "bg-white text-[#7a635c] ring-1 ring-[#e7dacf]"}`;
}

function portrait(id: string): string {
  return id === "hachiware" ? "/cats/cat-normal-128.webp" : `/cats/${id}/cat-normal-128.webp`;
}
