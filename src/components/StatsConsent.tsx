import { writeConsent } from "../stats.ts";
import { Sheet, SheetTitle } from "./ui/sheet.tsx";

/** What is sent, in the player's words. The settings row repeats the short form. */
const STATS_LINES = [
  "どのレベルで詰まりやすいか、どれくらいの時間で解けているかを知って、問題を良くするために使います。",
  "送るのは「何番のレベルを始めた・クリアした・ヒントを使った・煮干しが切れた」と、かかった時間や、いちばん長く考えた時間のおおよその幅、クリアのあとに押した評価（GOOD・ふつう・BAD）だけです。名前・盤面・端末を見分ける番号は送りません。",
  "集計は広告や追跡のない GoatCounter で行います。ブラウザの種類や国などのおおまかな数は、集計サービスの側で数えられます。",
  "設定からいつでも止められます。",
];

/** Asked once on the home screen after a few clears. Escape counts as 協力しない. */
export function StatsConsent({ onDone }: { onDone: (yes: boolean) => void }) {
  const answer = (yes: boolean) => {
    writeConsent(yes ? "yes" : "no");
    onDone(yes);
  };
  return (
    <Sheet onClose={() => answer(false)} data-testid="stats-consent">
      <SheetTitle className="text-lg font-black">遊び方の集計に協力しませんか？</SheetTitle>
      <ul className="mt-2 max-h-[55vh] space-y-1.5 overflow-y-auto text-sm leading-6 text-[#7a635c]">
        {STATS_LINES.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" data-testid="stats-no" className="h-11 rounded-full bg-white text-sm font-black text-[#6b4f45] ring-1 ring-[#eadfd8]" onClick={() => answer(false)}>
          協力しない
        </button>
        <button type="button" data-testid="stats-yes" className="h-11 rounded-full bg-[#3d302c] text-sm font-black text-white" onClick={() => answer(true)}>
          協力する
        </button>
      </div>
    </Sheet>
  );
}
