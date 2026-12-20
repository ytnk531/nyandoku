import { Crown, RotateCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { joinRanking, leaveRanking, loadBoard, rankingJoined, type Board } from "../ranking/ranking.ts";
import { displayName, type RankingRow } from "../ranking/score.ts";
import { honorFor } from "../game/honors.ts";
import { CatFace } from "./CatFace.tsx";
import { ScreenHeader } from "./ScreenHeader.tsx";

type Loaded = { state: "loading" } | { state: "failed" } | { state: "ready"; board: Board };

/**
 * ランキング (docs/ranking.md): everyone who joined, most collected points first. Players are
 * named after their cat and a number, so nobody types a name. Joining is a choice made here.
 */
export function RankingScreen({ onBack }: { onBack: () => void }) {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [joined, setJoined] = useState(rankingJoined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoaded({ state: "loading" });
    try {
      const board = await loadBoard();
      setJoined(rankingJoined());
      setLoaded({ state: "ready", board });
    } catch {
      setLoaded({ state: "failed" });
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function join() {
    setBusy(true);
    setMessage(null);
    const error = await joinRanking();
    setBusy(false);
    if (error) {
      setMessage(error);
      return;
    }
    setJoined(true);
    await reload();
  }

  async function leave() {
    setBusy(true);
    setMessage(null);
    const error = await leaveRanking();
    setBusy(false);
    if (error) {
      setMessage(error);
      return;
    }
    setJoined(false);
    await reload();
  }

  const me = loaded.state === "ready" ? loaded.board.me : null;
  return (
    <main data-testid="ranking-screen" className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <ScreenHeader backLabel="ホーム" onBack={onBack}>
        <h1 className="text-lg font-black leading-none whitespace-nowrap">ランキング</h1>
      </ScreenHeader>
      <p className="mt-3 px-1 text-sm leading-6 font-bold text-[#7a635c]">これまでにあつめたポイントの順です。ねこや飾りに使ったポイントも数えます。</p>

      <section data-testid="ranking-me" aria-label="あなたの順位" className="mt-3 rounded-[24px] bg-[#fff7f4] p-4 shadow-[0_4px_12px_rgba(120,80,60,0.08)]">
        {joined && me ? (
          <>
            <p className="text-xs font-black text-[#94621a]">あなた</p>
            <RowBody row={me.row} rank={me.rank} />
            <p className="mt-2 text-xs leading-5 font-bold text-[#7a635c]">クリアのあと、少しすると順位に反映されます。名前のねこは、ねこ部屋でえらんでいるねこです。</p>
          </>
        ) : joined && loaded.state === "loading" ? (
          <p className="text-sm font-bold text-[#7a635c]">読み込み中…</p>
        ) : !joined ? (
          <>
            <p className="text-sm leading-6 font-bold text-[#3d302c]">参加すると、えらんでいるねこの名前と番号（「はちわれ114」のような）で、あつめたポイントとクリアした数がほかのプレイヤーに見えます。</p>
            <button type="button" data-testid="ranking-join" disabled={busy} className="mt-3 h-11 w-full rounded-full bg-[#8d5e4a] text-sm font-black text-white disabled:opacity-60" onClick={() => void join()}>
              ランキングに参加する
            </button>
          </>
        ) : (
          <p className="text-sm font-bold text-[#7a635c]">あなたの記録はまだ届いていません。</p>
        )}
        {message ? (
          <p role="alert" className="mt-2 text-xs leading-5 font-bold text-[#b3261e]">
            {message}
          </p>
        ) : null}
      </section>

      <h2 className="mt-5 mb-2 px-1 text-sm font-black text-[#8d5e4a]">みんなの順位</h2>
      {loaded.state === "loading" ? (
        <p data-testid="ranking-loading" className="px-1 text-sm font-bold text-[#7a635c]">
          読み込み中…
        </p>
      ) : loaded.state === "failed" ? (
        <div data-testid="ranking-failed" role="alert" className="grid gap-2 px-1">
          <p className="text-sm leading-6 font-bold text-[#7a635c]">ランキングを読み込めませんでした。通信を確かめてください。</p>
          <button type="button" className="flex h-10 items-center justify-center gap-1.5 justify-self-start rounded-full bg-white px-4 text-sm font-black text-[#8d5e4a] ring-1 ring-[#e7dacf]" onClick={() => void reload()}>
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            読み込み直す
          </button>
        </div>
      ) : loaded.board.rows.length === 0 ? (
        <p data-testid="ranking-empty" className="px-1 text-sm font-bold text-[#7a635c]">
          まだだれも参加していません。
        </p>
      ) : (
        <ol data-testid="ranking-list" className="grid gap-2">
          {rankRows(loaded.board.rows).map(({ row, rank }) => (
            <li
              key={row.id}
              data-testid="ranking-row"
              data-mine={me?.row.id === row.id ? "true" : "false"}
              className={`rounded-[20px] px-4 py-2 shadow-[0_4px_12px_rgba(120,80,60,0.08)] ${me?.row.id === row.id ? "bg-[#fff1ea] ring-2 ring-[#e07a5f]" : "bg-white"}`}
            >
              <RowBody row={row} rank={rank} />
            </li>
          ))}
        </ol>
      )}

      {joined ? (
        <button type="button" data-testid="ranking-leave" disabled={busy} className="mt-6 self-center text-xs font-black text-[#7a635c] underline disabled:opacity-60" onClick={() => void leave()}>
          ランキングへの参加をやめる
        </button>
      ) : null}
    </main>
  );
}

/** Equal points share a place (1, 2, 2, 4). */
function rankRows(rows: RankingRow[]): { row: RankingRow; rank: number }[] {
  return rows.map((row, index) => {
    let first = index;
    while (first > 0 && rows[first - 1]!.points === row.points) first -= 1;
    return { row, rank: first + 1 };
  });
}

function RowBody({ row, rank }: { row: RankingRow; rank: number }) {
  // Drawn from the row's id, which only that player can write: no device can give itself a badge.
  const honor = honorFor(row.id);
  return (
    <div className="flex min-w-0 items-center gap-3 text-[#3d302c]">
      <span data-testid="ranking-rank" className="flex min-w-9 shrink-0 items-center justify-center gap-0.5 text-base font-black tabular-nums text-[#8d5e4a]">
        {rank <= 3 ? <Crown className="h-4 w-4 shrink-0 text-[#94621a]" aria-hidden="true" /> : null}
        {rank}
        <span className="sr-only">位</span>
      </span>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#fff1ea]" aria-hidden="true">
        <CatFace mood="smile" avatar={row.cat} equipped={honor ? { head: honor.accessory } : {}} className="h-9 w-9" sizes="36px" />
      </span>
      {/* Points sit under the name, not in a right column, so big text never pushes them off the row. */}
      <span className="min-w-0 flex-1">
        <span data-testid="ranking-name" className="block text-base leading-tight font-black [overflow-wrap:anywhere]">
          {displayName(row)}
          {honor ? (
            <span data-testid="ranking-badge" className="ml-1.5 inline-block rounded-full bg-[#fff1c2] px-2 py-0.5 align-middle text-xs font-black whitespace-nowrap text-[#7a4f00] ring-1 ring-[#e9b949]">
              {honor.badge}
            </span>
          ) : null}
        </span>
        <span className="flex flex-wrap items-baseline gap-x-2 text-xs font-bold text-[#7a635c]">
          <span data-testid="ranking-points" className="text-sm font-black whitespace-nowrap text-[#3d302c] tabular-nums">
            {row.points.toLocaleString("ja-JP")}pt
          </span>
          <span className="whitespace-nowrap">{row.clears}問クリア</span>
        </span>
      </span>
    </div>
  );
}
