import { useLayoutEffect, type ReactNode } from "react";
import { createContext, useContext } from "react";
import type { Equipped } from "../game/accessories.ts";
import { preloadAccessories, preloadCatSprites } from "./cat-sprites.ts";

export type AvatarLook = {
  avatar: string;
  equipped: Equipped;
};

const AvatarContext = createContext<AvatarLook>({ avatar: "hachiware", equipped: {} });

export function AvatarProvider({ look, children }: { look: AvatarLook; children: ReactNode }) {
  const equippedKey = `${look.equipped.head ?? ""}|${look.equipped.face ?? ""}|${look.equipped.neck ?? ""}`;
  useLayoutEffect(() => {
    preloadCatSprites(look.avatar);
    preloadAccessories([look.equipped.head, look.equipped.face, look.equipped.neck].filter((id): id is string => Boolean(id)));
  }, [look.avatar, equippedKey, look.equipped.head, look.equipped.face, look.equipped.neck]);
  return <AvatarContext.Provider value={look}>{children}</AvatarContext.Provider>;
}

export function useAvatarLook(): AvatarLook {
  return useContext(AvatarContext);
}
