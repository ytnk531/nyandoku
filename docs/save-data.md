# セーブデータ

更新で消えないように、ひとつの版付きの入れ物にまとめています。問題のクリアは、並び順ではなく問題の中身の指紋（安定ID）で覚えます。並びを変えても、別の問題のクリアにはなりません。

```json
{
  "schemaVersion": 4,
  "createdAt": "",
  "updatedAt": "",
  "progress": { "cleared": { "<安定ID>": { "firstClearedAt": "", "bestMs": 0 } } },
  "wallet": { "points": 0, "earnedLog": [] },
  "avatars": { "owned": ["hachiware"], "selected": "hachiware" },
  "accessories": { "owned": [], "equipped": {} },
  "ratings": { "<安定ID>": { "rating": "good", "reasons": [], "text": "", "at": "" } },
  "feedback": { "installId": "", "outbox": [] },
  "settings": {},
  "lastPuzzleId": null,
  "games": {}
}
```

`games` は途中の盤で、いまの問題IDのままです。残り煮干しは `lives`（最初は3）として同じ盤に残し、読み直しても戻りません。クリア記録とポイントと評価は安定IDのままです。

## 移行

読み込み時に、知っている版まで前へ進めるだけです。v1 は指紋がまだカタログにあるものだけを引き継ぎます。v2（これまで本番に入っていた `nyandoku-save-v2`）は、クリアを安定IDへ移し、その問題のポイントを一度だけ足します。古いキーは控えとして残し、消しません。開発は `nyandoku-dev-save-v2`、ステージングは `nyandoku-stg-save-v2` です。作業用キーは同じ接頭辞の `save-v3` のままです。中の `schemaVersion` が 4 です。

各難易度50問へ絞ったとき、v3 のクリア数を難易度ごとに数えます。新しい50問の先頭から、その数（最大50）をクリア済みにします。問題が違っていても構いません。ポイント、ねこ、アクセサリー、評価は足さず、減らしません。以前の開放数は `progress.unlockFloor` に残し、新しい10問ごとの開放より狭くしません。これは一度だけです。もう一度読み込んでもクリアは増えません。古い指紋は消さず残します。

問題を作り直したときは、`src/data/puzzle-aliases.json` に古い安定IDから新しい安定IDを書きます。古い記録は残し、ポイントは減らしません。対応を書かない場合、古いIDはもらった履歴として残り、新しい問題は別のクリアになります。

知らない項目は残します。アプリより新しい `schemaVersion` は読みますが、上書きしません。JSON が壊れていたら、中身を `<キー>-corrupt-<時刻>` にコピーしてから、その作業用キーだけ新しい空のセーブにします。控えは消しません。

## ブラウザの更新

Service Worker はキャッシュの入れ替えだけで、localStorage には触れません。同じ内容を IndexedDB（`<接頭辞>-mirror`）にも書き、`navigator.storage.persist()` を一度頼みます。localStorage が空で控えだけあるときは、起動時にそちらを戻します。

設定の「セーブデータを書き出す / 読み込む」で、コードのコピーか JSON ファイルとして持ち出せます。別の端末や、ブラウザのデータを消したあとに戻せます。
