import { isIosBrowserTab, promptInstall, useCanInstall } from "../install.ts";

const DEFAULT_CLASS = "mt-3 h-11 w-full rounded-full bg-white text-sm font-black text-[#8d5e4a] ring-1 ring-[#eadfd8]";

/** Shown only when the browser offers to install the app (Chrome, Edge). */
export function InstallButton({ label = "ホーム画面に追加", className = DEFAULT_CLASS, testId = "install-app" }: { label?: string; className?: string; testId?: string }) {
  const can = useCanInstall();
  if (!can) return null;
  return (
    <button type="button" data-testid={testId} className={className} onClick={() => void promptInstall()}>
      {label}
    </button>
  );
}

/** The iPhone way to the same place, as one line of text (Safari has no install prompt). */
export function IosInstallHint({ text }: { text: string }) {
  if (typeof navigator === "undefined" || !isIosBrowserTab()) return null;
  return (
    <p data-testid="ios-install-hint" className="text-center text-[11px] font-bold leading-4 text-[#7a635c]">
      {text}
    </p>
  );
}
