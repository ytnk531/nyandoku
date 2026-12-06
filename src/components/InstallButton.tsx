import { promptInstall, useCanInstall } from "../install.ts";

/** Shown only when the browser offers to install the app (Chrome, Edge). */
export function InstallButton() {
  const can = useCanInstall();
  if (!can) return null;
  return (
    <button type="button" data-testid="install-app" className="mt-3 h-11 w-full rounded-full bg-white text-sm font-black text-[#8d5e4a] ring-1 ring-[#eadfd8]" onClick={() => void promptInstall()}>
      ホーム画面に追加
    </button>
  );
}
