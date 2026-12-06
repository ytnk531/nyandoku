import { useEffect, useState } from "react";
import { browserFacts, mayEvictUnusedData, storagePersisted } from "../storage-risk.ts";

/** In Safari, says that a week away can wipe progress, and what keeps it. Shown next to the export. */
export function SaveRisk() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!mayEvictUnusedData(browserFacts())) return;
    let cancel = false;
    void storagePersisted().then((kept) => {
      if (!cancel && !kept) setShow(true);
    });
    return () => {
      cancel = true;
    };
  }, []);
  if (!show) return null;
  return (
    <p data-testid="save-risk" className="rounded-2xl bg-white px-3 py-2 text-[11px] leading-5 font-bold text-[#6f5a53] ring-1 ring-[#eadfd8]">
      Safari は、7日ほど開かないサイトのデータを消すことがあります。共有ボタンから「ホーム画面に追加」して遊ぶと消えにくくなります。ときどき書き出して控えを残すと安心です。
    </p>
  );
}
