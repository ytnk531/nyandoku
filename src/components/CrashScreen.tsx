import { Component, type ReactNode } from "react";
import { STORAGE_KEY } from "../env.ts";
import { appVersion } from "../feedback/send.ts";
import { readItem } from "../local-store.ts";

type Props = { children: ReactNode };
type State = { failed: boolean };

/**
 * Last line of defence: an exception while rendering would otherwise leave a
 * blank page. The save lives in localStorage and IndexedDB, so reloading is
 * safe and is what we offer first. If one screen keeps failing, home is a way
 * around it, and the raw save can be written out as it is, without parsing,
 * so a copy survives even when the save itself is what breaks.
 */
export class CrashScreen extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    console.error("nyandoku crashed", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const saved = readItem(STORAGE_KEY);
    return (
      <main data-testid="crash-screen" className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
        {/* Read out at once (main itself may not take role="alert"). */}
        <div role="alert" className="flex flex-col gap-4">
          <h1 className="text-lg font-black text-[#3d302c]">うまく表示できませんでした</h1>
          <p className="text-sm leading-6 font-bold text-[#7a635c]">クリアの記録は端末に残っています。読み込み直すと続きから遊べます。</p>
        </div>
        <button type="button" className="h-11 rounded-full bg-[#3d302c] px-6 text-sm font-black text-white" onClick={() => window.location.reload()}>
          読み込み直す
        </button>
        <button type="button" data-testid="crash-home" className="h-11 rounded-full bg-white px-6 text-sm font-black text-[#3d302c] ring-1 ring-[#e7dacf]" onClick={openHome}>
          ホームから開き直す
        </button>
        {saved ? (
          <button type="button" data-testid="crash-save" className="h-11 rounded-full bg-white px-6 text-sm font-black text-[#3d302c] ring-1 ring-[#e7dacf]" onClick={() => downloadSave(saved)}>
            セーブデータをファイルに保存
          </button>
        ) : null}
        <p data-testid="crash-version" className="text-[11px] font-bold text-[#7a635c]">版 {appVersion()}</p>
      </main>
    );
  }
}

function openHome() {
  window.location.hash = "#/";
  window.location.reload();
}

function downloadSave(json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "nyandoku-save.json";
  link.click();
  URL.revokeObjectURL(url);
}
