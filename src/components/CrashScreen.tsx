import { Component, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { failed: boolean };

/**
 * Last line of defence: an exception while rendering would otherwise leave a
 * blank page. The save lives in localStorage and IndexedDB, so reloading is
 * safe and is what we offer.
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
    return (
      <main role="alert" data-testid="crash-screen" className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-lg font-black text-[#3d302c]">うまく表示できませんでした</p>
        <p className="text-sm leading-6 font-bold text-[#7a635c]">クリアの記録は端末に残っています。読み込み直すと続きから遊べます。</p>
        <button type="button" className="h-11 rounded-full bg-[#3d302c] px-6 text-sm font-black text-white" onClick={() => window.location.reload()}>
          読み込み直す
        </button>
      </main>
    );
  }
}
