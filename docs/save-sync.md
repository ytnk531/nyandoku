# ほかの端末との引き継ぎ

設定の「ほかの端末と引き継ぐ」で Google にログインすると、同じセーブを別の端末でも続けられます。ユーザー登録はなく、ログインしなくてもいままでどおり端末の中だけで遊べます。設計の背景は [設計ドキュメント](https://claude.ai/artifact/Q6ULEcGMAWqLyFZgM8pwXi) にあります。

## しくみ

- ゲームはいつも端末のセーブ（`docs/save-data.md`）から遊びます。クラウドの写しは、同じ人の端末どうしをつなぐ中継です。ログインしていない人も、同じ形の写しを匿名アカウントでサーバーに持ちます（`docs/server-data.md`）。
- ログインは Firebase Authentication の Google ログインを、ポップアップで開きます（`src/sync/firebase.ts`）。リダイレクト式は、Firebase Hosting 以外（deed.page）ではブラウザがサードパーティのストレージを止めるため使いません。
- 写しは Cloud Firestore（東京、`asia-northeast1`）の `envs/{dev|stg|prod}/saves/{uid}` に1文書です。中身は `save`（セーブの JSON を gzip して base64、先頭 `g1:`。圧縮できないブラウザは `j1:` で生の JSON）、`schemaVersion`、`rev`、`updatedAt` です。戻すの記録（`history`）と端末ID（`installId`）は送りません。
- 同期は「クラウドを読む → `mergeSaves` でまとめる → 変わっていれば書く」を1つのトランザクションで行います（`src/sync/sync.ts`、`src/sync/reconcile.ts`）。`mergeSaves`（`src/merge-saves.ts`）は順番を入れ替えても、何度やっても同じ結果になるので、端末が同時に書いても失うものがありません。
- 匿名の写しがある端末で初めてログインし、その Google アカウントがまだどこでも使われていなければ、匿名アカウントがそのまま Google アカウントになり、写しもそのまま使います（聞きません）。ほかの端末で使われていたら、匿名の写しを消してから下の手順でまとめます。
- 同期するのは、アプリを開いたとき、ゲームが書いてから30秒静かになったとき、画面を離れたとき、回線が戻ったとき、設定の「いま同期する」です。ログインした端末だけで、印は `<接頭辞>-sync-v1` です。
- 初めてログインした端末に、クラウドにも端末にもクリアがあるときだけ、「まとめる」「クラウドのほうを使う」「やめる」を聞きます。どちらでも、それまでの端末のセーブは読み込みの控え（`-before-import`）に入り、「読み込む前のデータに戻す」で戻せます。
- アプリより新しい `schemaVersion` の写しは読みません（「アプリを更新すると同期できます」）。

## Firebase の設定

プロジェクトは `nyandoku-58f2d`（Spark、無料）で、持ち主の Google アカウントにあります。

- Authentication: Google と匿名（ランキング用、`docs/ranking.md`）を有効。承認済みドメインに `nyandoku.deed.page`、`nyandoku-stg.deed.page`、`nyandoku-dev.deed.page`。
- Firestore: Standard、東京。ルールはリポジトリの `firestore.rules` と同じものをコンソールで公開しています。変えたら、コンソールの「ルール」に貼って公開します。
- ウェブアプリの設定値（`src/sync/config.ts`）は公開してよい値です。守っているのはルールです（本人の `uid` の文書だけ読み書きでき、`rev` が1ずつ増える書き込みだけを通します）。
- CSP（`vite.config.ts`）に、ログインと同期の接続先を `src/sync/origins.ts` から足しています。

## テスト

e2e のビルドは `VITE_SYNC_FAKE=1` で、クラウドを localStorage の `nyandoku-fake-cloud` に置く偽物（`src/sync/fake.ts`）を使います。2台の端末は、1つのページの写しを別のページへ渡して試します（`e2e/sync.spec.ts`）。まとめ方は `tests/merge-saves.test.ts`、同期の手順は `tests/sync-reconcile.test.ts` です。
