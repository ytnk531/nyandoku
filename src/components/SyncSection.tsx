import { useEffect, useState } from "react";
import { deleteCloudSave, onSyncStatus, resumeServerCopy, signInAndLink, signOutOfSync, syncNow, syncStatus, type FirstLinkChoice, type FirstLinkQuestion, type SyncStatus } from "../sync/sync.ts";

/**
 * 「ほかの端末と引き継ぐ」 in settings: Google sign-in, then automatic sync (src/sync/sync.ts).
 * The first sign-in on a device that already has progress asks before joining it with the cloud.
 * Without Google, it says the progress is also kept on the server (anonymously) and lets the
 * player delete that copy, or turn it back on.
 */
export function SyncSection() {
  const [status, setStatus] = useState<SyncStatus>(syncStatus);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [question, setQuestion] = useState<{ ask: FirstLinkQuestion; answer: (choice: FirstLinkChoice) => void } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => onSyncStatus(setStatus), []);

  async function signIn() {
    setBusy(true);
    setMessage(null);
    const error = await signInAndLink(
      (ask) =>
        new Promise<FirstLinkChoice>((resolve) => {
          setQuestion({
            ask,
            answer: (choice) => {
              setQuestion(null);
              resolve(choice);
            },
          });
        }),
    );
    setBusy(false);
    setMessage(error ? { text: error, failed: true } : { text: "引き継ぎを始めました。ほかの端末でも同じ Google アカウントでログインしてください。", failed: false });
  }

  async function syncAgain() {
    setBusy(true);
    setMessage(null);
    await syncNow();
    setBusy(false);
  }

  async function signOut() {
    setBusy(true);
    await signOutOfSync();
    setBusy(false);
    setMessage({ text: "ログアウトしました。この端末のセーブはそのままです。", failed: false });
  }

  async function removeCloud() {
    setBusy(true);
    const error = await deleteCloudSave();
    setBusy(false);
    setConfirmDelete(false);
    setMessage(error ? { text: error, failed: true } : { text: "クラウドのデータを消しました。この端末のセーブはそのままです。", failed: false });
  }

  async function resume() {
    setBusy(true);
    setMessage(null);
    await resumeServerCopy();
    setBusy(false);
  }

  const linked = status.state !== "off" && status.account === "google";
  const deleteControls = confirmDelete ? (
    <div className="mt-2 grid gap-2">
      <p className="text-xs leading-5 font-bold text-[#a33a4d]">
        {linked ? "クラウドのデータを消すと、ほかの端末へ引き継げなくなります。この端末のセーブは残ります。" : "サーバーの記録を消すと、ランキングからも外れます。この端末のセーブは残ります。"}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" data-testid="sync-delete-confirm" disabled={busy} className="h-10 rounded-full bg-[#a33a4d] text-xs font-black text-white disabled:opacity-60" onClick={() => void removeCloud()}>
          消す
        </button>
        <button type="button" className="h-10 rounded-full bg-white text-xs font-black ring-1 ring-[#e7dacf]" onClick={() => setConfirmDelete(false)}>
          やめる
        </button>
      </div>
    </div>
  ) : (
    <button type="button" data-testid="sync-delete" className="mt-2 text-xs font-bold text-[#7a635c] underline" onClick={() => setConfirmDelete(true)}>
      {linked ? "クラウドのデータを消す" : "サーバーの記録を消す"}
    </button>
  );
  return (
    <section data-testid="sync" aria-labelledby="sync-title" className="mt-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-[#f0e4dc]">
      <h3 id="sync-title" className="text-sm font-black">
        ほかの端末と引き継ぐ
      </h3>
      {question ? (
        <div data-testid="sync-question" className="mt-1 grid gap-2">
          <p className="text-xs leading-5 font-bold text-[#3d302c]">クラウドにもセーブがあります。どうしますか？</p>
          <p className="text-xs leading-5 font-bold text-[#7a635c]">
            この端末: {question.ask.device.clears}問クリア・{question.ask.device.points}pt
            <br />
            クラウド: {question.ask.cloud.clears}問クリア・{question.ask.cloud.points}pt
          </p>
          <button type="button" data-testid="sync-merge" className="h-10 rounded-full bg-[#3d302c] text-xs font-black text-white" onClick={() => question.answer("merge")}>
            まとめる（おすすめ）
          </button>
          <button type="button" data-testid="sync-use-cloud" className="h-10 rounded-full bg-white text-xs font-black ring-1 ring-[#e7dacf]" onClick={() => question.answer("cloud")}>
            クラウドのほうを使う
          </button>
          <button type="button" data-testid="sync-cancel" className="h-10 rounded-full bg-white text-xs font-black ring-1 ring-[#e7dacf]" onClick={() => question.answer("cancel")}>
            やめる
          </button>
          <p className="text-[11px] leading-5 font-bold text-[#7a635c]">どちらを選んでも、いまのこの端末のデータは「読み込む前のデータに戻す」で戻せます。</p>
        </div>
      ) : linked ? (
        <>
          <p data-testid="sync-state" className="mt-1 text-xs leading-5 font-bold text-[#7a635c]">
            {status.state === "syncing" ? "同期しています…" : status.state === "failed" ? status.message : `Google で引き継ぎ中です。${lastSyncText(status.lastSyncAt)}`}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" data-testid="sync-now" disabled={busy || status.state === "syncing"} className="h-10 rounded-full bg-[#3d302c] text-xs font-black text-white disabled:opacity-60" onClick={() => void syncAgain()}>
              いま同期する
            </button>
            <button type="button" data-testid="sync-sign-out" disabled={busy} className="h-10 rounded-full bg-white text-xs font-black ring-1 ring-[#e7dacf] disabled:opacity-60" onClick={() => void signOut()}>
              ログアウト
            </button>
          </div>
          {deleteControls}
        </>
      ) : (
        <>
          <p className="mt-1 text-xs leading-5 font-bold text-[#7a635c]">Google でログインすると、スマホとパソコンなどで同じセーブを続けられます。登録はいりません。ログインしなくても、この端末ではいままでどおり遊べます。</p>
          <button type="button" data-testid="sync-sign-in" disabled={busy} className="mt-2 h-10 w-full rounded-full bg-[#3d302c] text-xs font-black text-white disabled:opacity-60" onClick={() => void signIn()}>
            Google でログインして引き継ぐ
          </button>
          <p className="mt-1 text-[11px] leading-5 font-bold text-[#7a635c]">クラウド（Google の Firebase）に置くのはセーブだけです。名前やメールアドレスはセーブに入れません。</p>
          {status.state === "off" ? (
            <div className="mt-2">
              <p data-testid="server-copy-state" className="text-[11px] leading-5 font-bold text-[#7a635c]">
                サーバーへの保存は止めています。
              </p>
              <button type="button" data-testid="server-copy-resume" disabled={busy} className="mt-1 text-xs font-bold text-[#7a635c] underline disabled:opacity-60" onClick={() => void resume()}>
                サーバーにも保存する
              </button>
            </div>
          ) : (
            <div className="mt-2">
              <p data-testid="server-copy-state" className="text-[11px] leading-5 font-bold text-[#7a635c]">
                ログインしていなくても、進み具合（クリア・ポイント・ねこ・途中の盤）は、だれのものか分からない形でサーバーにも保存しています。
                {status.state === "failed" ? status.message : lastSyncText(status.lastSyncAt).replace("同期しました", "保存しました")}
              </p>
              {deleteControls}
            </div>
          )}
        </>
      )}
      <div role="status">
        {message ? (
          <p data-testid="sync-message" data-failed={message.failed} className={`mt-2 text-xs font-bold ${message.failed ? "text-[#a33a4d]" : "text-[#23735a]"}`}>
            {message.text}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function lastSyncText(at: string | null): string {
  if (!at) return "";
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000));
  if (minutes < 1) return "さきほど同期しました。";
  if (minutes < 60) return `${minutes}分前に同期しました。`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}時間前に同期しました。`;
  return `${Math.round(hours / 24)}日前に同期しました。`;
}
