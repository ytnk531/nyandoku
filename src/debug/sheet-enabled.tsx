import type { ReactNode } from "react";
import { CatFace } from "../components/CatFace.tsx";
import { CAT_SPRITES, type CatSpriteName } from "../components/cat-sprites.ts";
import { ACCESSORIES, type AccessorySlot, type Equipped } from "../game/accessories.ts";
import { CATS } from "../game/avatars.ts";
import type { CatMood } from "../game/cat-mood.ts";

export const ACCESSORY_SHEET = true;

const MOOD: Record<CatSpriteName, CatMood> = {
  normal: "calm",
  smile: "smile",
  sleep: "sleep",
  worried: "worry",
  blink: "blink",
  surprised: "startle",
};

/** Every cat, expression, and accessory on one page. Dev and staging only. e2e/accessory-sheet.spec.ts snapshots it. */
export function AccessoryDebug(): ReactNode {
  const columns = [...ACCESSORIES.map((item) => item.id), "combo"];
  return (
    <main className="min-h-dvh bg-[#fffaf8] p-3 text-[#3d302c]" data-testid="accessory-sheet">
      <h1 className="mb-3 text-sm font-black">アクセサリーの当たり</h1>
      {CATS.map((cat) => (
        <section key={cat.id} className="mb-4" data-cat={cat.id}>
          <h2 className="mb-1 text-xs font-black">{cat.name}</h2>
          <div className="grid gap-1" style={{ gridTemplateColumns: `4rem repeat(${columns.length}, 6rem)` }}>
            <div />
            {columns.map((id) => (
              <div key={id} className="truncate text-center text-[10px] font-bold text-[#7a635c]">
                {id === "combo" ? "同時" : (ACCESSORIES.find((item) => item.id === id)?.name ?? id)}
              </div>
            ))}
            {CAT_SPRITES.map((sprite) => (
              <Row key={sprite} cat={cat.id} sprite={sprite} columns={columns} />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}

function Row({ cat, sprite, columns }: { cat: string; sprite: CatSpriteName; columns: string[] }) {
  return (
    <>
      <div className="flex items-center text-[10px] font-bold text-[#7a635c]">{sprite}</div>
      {columns.map((id) => (
        // Not clipped: the cat takes 70% so hats and collars have the OVERFLOW room every real screen gives them.
        <div key={id} className="relative flex h-24 w-24 items-center justify-center bg-white" data-testid="accessory-cell" data-cat={cat} data-sprite={sprite} data-item={id}>
          <CatFace mood={MOOD[sprite]} avatar={cat} equipped={worn(id)} sizes="72px" className="h-[70%] w-[70%]" />
        </div>
      ))}
    </>
  );
}

function worn(id: string): Equipped {
  if (id === "combo") return { head: "straw-hat", face: "glasses", neck: "collar-red-bell" };
  const item = ACCESSORIES.find((entry) => entry.id === id);
  const slot: AccessorySlot = item?.slot ?? "head";
  return { [slot]: id };
}
