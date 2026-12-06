import { useState } from "react";
import { flushPlayLog, playLogCount, playLogJson } from "../playlog.ts";

/** Settings row that saves the local play log as a file, for playtests. */
export function PlayLogTools() {
  const [message, setMessage] = useState<string | null>(null);

  function download() {
    flushPlayLog();
    const count = playLogCount();
    if (count === 0) {
      setMessage("まだ記録がありません。");
      return;
    }
    const blob = new Blob([playLogJson()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `nyandoku-playlog-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage(`${count}回分の記録を保存しました。`);
  }

  return (
    <div className="mt-3 grid gap-2">
      <p data-testid="playlog-note" className="text-[11px] leading-5 font-bold text-[#7a635c]">
        遊んだ手順は、この端末の中だけに残ります。問題づくりの参考に送ってもらうときは、ここからファイルにしてください。
      </p>
      <button type="button" data-testid="playlog-download" className="h-10 rounded-full bg-white text-xs font-black ring-1 ring-[#e7dacf]" onClick={download}>
        遊んだ記録を書き出す
      </button>
      {message ? <p data-testid="playlog-message" className="text-xs font-bold text-[#2f8f6e]">{message}</p> : null}
    </div>
  );
}
