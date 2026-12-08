import { useState } from "react";
import { SaveRisk } from "./SaveRisk.tsx";

type SaveToolsProps = {
  json: string;
  onImport: (raw: string) => Promise<string | null>;
  /** Join the pasted save into this device's instead of replacing it. */
  onMergeImport?: (raw: string) => Promise<string | null>;
  /** Put back the save from before the last import. */
  onUndoImport?: () => Promise<string | null>;
  canUndoImport?: () => boolean;
};

export function SaveTools({ json, onImport, onMergeImport, onUndoImport, canUndoImport }: SaveToolsProps) {
  const [mode, setMode] = useState<"idle" | "export" | "import">("idle");
  const [text, setText] = useState("");
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [imported, setImported] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(json);
      setMessage({ text: "コピーしました。", failed: false });
    } catch {
      setMessage({ text: "コードを選んでコピーしてください。", failed: true });
    }
  }

  function download() {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "nyandoku-save.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function load(raw: string, merge = false) {
    const error = merge && onMergeImport ? await onMergeImport(raw) : await onImport(raw);
    setMessage(error ? { text: error, failed: true } : { text: merge ? "このデータとまとめました。" : "読み込みました。", failed: false });
    if (!error) {
      setMode("idle");
      setImported(true);
    }
  }

  async function undo() {
    if (!onUndoImport) return;
    const error = await onUndoImport();
    setMessage(error ? { text: error, failed: true } : { text: "読み込む前のデータに戻しました。", failed: false });
    // After two imports in a row, a second undo goes back to the save from before both.
    if (!error) setImported(canUndoImport?.() ?? false);
  }

  return (
    <div className="mt-3 grid gap-2">
      <p data-testid="privacy-note" className="text-[11px] leading-5 font-bold text-[#7a635c]">
        問題の評価は任意で、匿名です。送るのは問題のID、選んだ理由、自由記述、クリア時間、ミスの回数、ランダムな端末IDだけです。名前やアカウントは使いません。
      </p>
      <SaveRisk />
      {mode === "idle" ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" data-testid="save-export" className="h-10 rounded-full bg-white text-xs font-black ring-1 ring-[#e7dacf]" onClick={() => setMode("export")}>
            セーブデータを書き出す
          </button>
          <button type="button" data-testid="save-import-open" className="h-10 rounded-full bg-white text-xs font-black ring-1 ring-[#e7dacf]" onClick={() => setMode("import")}>
            読み込む
          </button>
        </div>
      ) : null}
      {mode === "export" ? (
        <div>
          <textarea data-testid="save-code" aria-label="セーブデータのコード" readOnly value={json} className="h-24 w-full rounded-2xl bg-white p-2 text-[10px] leading-4 ring-1 ring-[#e7dacf]" />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" data-testid="save-copy" className="h-10 rounded-full bg-[#3d302c] text-xs font-black text-white" onClick={() => void copy()}>
              コピー
            </button>
            <button type="button" data-testid="save-download" className="h-10 rounded-full bg-white text-xs font-black ring-1 ring-[#e7dacf]" onClick={download}>
              ファイルで保存
            </button>
          </div>
        </div>
      ) : null}
      {mode === "import" ? (
        <div>
          <textarea data-testid="save-import-text" aria-label="読み込むセーブデータのコード" value={text} placeholder="書き出したコードを貼り付け" className="h-24 w-full rounded-2xl bg-white p-2 text-[10px] leading-4 ring-1 ring-[#e7dacf]" onChange={(event) => setText(event.target.value)} />
          <input
            data-testid="save-import-file"
            aria-label="セーブデータのファイルを選ぶ"
            type="file"
            accept="application/json,.json"
            className="mt-2 block w-full text-xs file:mr-2 file:min-h-9 file:rounded-full file:border file:border-solid file:border-[#e7dacf] file:bg-white file:px-3 file:font-bold file:text-[#7a635c]"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              void file.text().then((raw) => setText(raw));
            }}
          />
          {onMergeImport ? (
            <>
              {/* Joining keeps everything from both, so it is the safe first choice. */}
              <button type="button" data-testid="save-import-merge" className="mt-2 h-10 w-full rounded-full bg-[#3d302c] text-xs font-black text-white" onClick={() => void load(text, true)}>
                いまのデータとまとめる
              </button>
              <button type="button" data-testid="save-import" className="mt-2 h-10 w-full rounded-full bg-white text-xs font-black ring-1 ring-[#e7dacf]" onClick={() => void load(text)}>
                このデータに置き換える
              </button>
              <p className="mt-1 text-[11px] leading-5 font-bold text-[#7a635c]">まとめると、両方のクリア・ねこ・アクセサリーが残ります。同じ問題のポイントは1回分です。</p>
            </>
          ) : (
            <button type="button" data-testid="save-import" className="mt-2 h-10 w-full rounded-full bg-[#3d302c] text-xs font-black text-white" onClick={() => void load(text)}>
              このデータに置き換える
            </button>
          )}
        </div>
      ) : null}
      {/* Always in the page, so the result of a copy or an import is read out. A failure is red, not the green of success. */}
      <div role="status">
        {message ? (
          <p data-testid="save-message" data-failed={message.failed} className={`text-xs font-bold ${message.failed ? "text-[#a33a4d]" : "text-[#23735a]"}`}>
            {message.text}
          </p>
        ) : null}
      </div>
      {imported && onUndoImport ? (
        // A wrong file should not cost the progress it replaced.
        <button type="button" data-testid="save-import-undo" className="h-10 rounded-full bg-white text-xs font-black ring-1 ring-[#e7dacf]" onClick={() => void undo()}>
          読み込む前のデータに戻す
        </button>
      ) : null}
    </div>
  );
}
