import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The bar at the top of the levels and play screens. The back button says where it goes
 * ("ホーム" or "レベル一覧"), so the arrow never surprises the player.
 */
export function ScreenHeader({ backLabel, onBack, children, right, covered = false }: { backLabel: string; onBack: () => void; children: ReactNode; right?: ReactNode; covered?: boolean }) {
  return (
    // `covered`: a card floats over the bar (the play screen's hint), so hide it rather than
    // let its edges peek out around the card.
    <header data-testid="screen-header" className={`${covered ? "invisible" : ""} grid grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center gap-2`}>
      <button
        type="button"
        data-testid="back"
        aria-label={`${backLabel}へ戻る`}
        className="flex h-11 max-w-full items-center gap-1 justify-self-start rounded-full bg-white pr-3.5 pl-2.5 max-[339px]:px-3 text-sm font-black whitespace-nowrap text-[#8d5e4a] shadow-[0_4px_12px_rgba(120,80,60,0.1)]"
        onClick={onBack}
      >
        <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
        {/* On the narrowest screens (a large text setting) the arrow alone keeps the title in view. */}
        <span className="max-[339px]:sr-only">{backLabel}</span>
      </button>
      <div data-testid="screen-title" className="text-center text-[#8d5e4a]">{children}</div>
      <div className="flex justify-self-end">{right}</div>
    </header>
  );
}
