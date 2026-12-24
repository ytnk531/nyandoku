# リリース

にゃんどくは3つの公開先を分けます。公開の本体は GitHub の https://github.com/ytnk531/nyandoku です。`main` への push と pull request で検査が走り、`main` で検査が通ったあと開発とステージングへ出します。

| 環境 | URL | いつ出るか |
| --- | --- | --- |
| 開発 | https://nyandoku-dev.deed.page/ | `main` で検査が通ったあと。画面右上に DEV |
| ステージング | https://nyandoku-stg.deed.page/ | `main` で検査が通ったあと。画面右上に STG |
| 本番 | https://nyandoku.deed.page/ | 1日10回、その時点のステージングを昇格。印は出さない |

開発のクリア演出は <https://nyandoku-stg.deed.page/?demo=clear> で、通常と超難問を切り替えて「もう一度」で再生できます。表情の見本は <https://nyandoku-stg.deed.page/?demo=faces> です。

保存キーと Service Worker のキャッシュ名は環境ごとに違います。いまの保存キーは `nyandoku-save-v3` です。以前の `nyandoku-save-v2` は移行の控えとして残し、消しません。開発は `nyandoku-dev-`、ステージングは `nyandoku-stg-` で始まります。サイトのホストも別なので、端末の中では混ざりません。形の詳細は `docs/save-data.md` です。

ページ本体（HTML）は Service Worker でもネットワークを先に取りに行き、つながらないときだけ手元に控えた `index.html` を返します。なので公開のあとは、再読み込みすれば新しい版が開きます。HTML を控えから先に返すと、新しい Service Worker が裏で入り終わるまで古い版のままになるためです。開いたままのタブやホーム画面のアプリでも、前に戻ったときと30分おきに新しい版を確かめます。新しい版が見つかっても、遊んでいる画面をその場で読み込み直しはしません。ページが裏に回ったときか、ほかの画面へ移ったとき（hashchange）に切り替えます（`src/update-reload.ts`）。そのあいだに古い版の遅れて読むファイルが消えていたら、`src/chunk-recovery.ts` が1回だけ読み込み直します。

開発とステージングは、帯を見比べられるように全レベルが最初から開きます。レベル一覧には難しさ、楽しさ（ねこ心拍）、ソルバーの段が出て、番号かスライダーで飛びます。この印と全開放は `VITE_UNLOCK_ALL` を付けた `build:dev` と `build:stg` だけです。本番の `npm run build` には付けないので、解放は最初の10問と、クリアごとに5問のままです。分布は `docs/difficulty-bands.md` です。

## 自動で本番へ出す時刻（日本時間）

8:00 から 23:00 まで、100分おきに10回です。GitHub Actions の cron は UTC なので、次の3本です。

| 日本時間 | UTC |
| --- | --- |
| 8:00、13:00、18:00、23:00 | 23:00、4:00、9:00、14:00 |
| 9:40、14:40、19:40 | 0:40、5:40、10:40 |
| 11:20、16:20、21:20 | 2:20、7:20、12:20 |

ステージングの `release.json` と本番の `release.json` の git の sha が同じなら、何もしません。違うときは、そのステージングの sha の `ci`（checks と e2e）が通っていることを確かめ、その sha を本番の設定でビルドし直して出します（plan → deploy の2段）。e2e はもう一度は回しません。`ci` の e2e と同じビルドの設定で（違うのは集計先だけ）、Actions の時間を倍使うだけだったためです。出したあとの Chrome での確認（下）が本番そのものを見ます。ステージングのビルドをそのままコピーはしません。DEV や STG の印と、保存キーの違いが本番に入らないようにするためです。昇格は同時に何本走ってもかまいません。本番がもうそのコミットなら出し直さず、本番より古いコミットなら出しません（`deploy-site.ts --skip-if-older`）。順番待ちを取り消して cancelled（×印）にしないためです。先に始まってまだ走っている昇格が同じコミットを出すと決めていたら、あとの方は plan で止まり、deploy を繰り返しません（`scripts/promote.ts`、注記に先の実行の URL が出ます）。

## 大きく変わる変更

次に当てはまる差分は、体験が大きく変わるものとして扱います。

- 操作の意味が変わる。タップ、ドラッグ、ボタンの役割。
- 問題を入れ替える、並びやルールが変わる。
- 保存データの形やキーが変わる。続きが消える、環境のあいだで混ざる。
- 画面の構成が変わる。新しい画面、クリアしたあとの流れ。
- 配色、ねこの見た目、演出、音、振動が変わる。

文言だけの修正、内部の整理、テスト、DEV と STG の印だけでは、大きく変わったことにはしません。不具合を直して、説明どおりの遊びに戻る変更も同様です。

大きく変わるコミットは、メッセージの末尾に次の2行を付けます。

```text
Experience-Change: yes
Release-Note: 2026-12-03-cats-and-clear
```

`Release-Note` の値は `docs/release-notes/<id>.json` のファイル名です。同じ id を `src/release/notes.ts` からアプリへ渡します。アプリは「お知らせ」として、まだ読んでいないうちのいちばん新しい1件だけを出します（たまった分をまとめて読ませない）。

ふつうのノートは勝手に開きません。ホームの右上に「お知らせ」が出て、押すと開きます。遊び方が変わる、セーブに関わるなど、開いた人に必ず知らせたいものだけ JSON に `"important": true` を付けます。付けたノートは次に開いたとき自動で出ます。迷ったら付けません。

ノートを足すときは、JSON を置いて `src/release/notes.ts` の import の末尾と一覧の末尾（1行に1つ）に足すだけです。このファイルは `.gitattributes` で union マージにしてあるので、別のセッションが同時にノートを足しても rebase でぶつかりません。e2e と `visual-check` は `e2e/seen.ts` の `skipIntros()` で最新のノートを既読にするので、テストの書き換えは要りません。

どちらかが欠けていると `scripts/release-gate.ts` が失敗し、本番への昇格は止まります。同じ検査は push のたびに `ci`（checks）でも、その push で入ったコミットに対して走るので、付け忘れはその場で赤くなります。`Experience-Change` の無いコミットは止めません。

## GitHub Actions

| ワークフロー | いつ | すること |
| --- | --- | --- |
| `ci` の checks | push と pull request、Actions の「Run workflow」 | `npm run lint`・警告の上限・`npm run typecheck`・`npm test`・`npm run check`・リリースノートの検査。e2e と同時に走ります |
| `ci` の e2e | 同上 | Playwright の Chromium で、変更に関わる e2e（下の「変えたところだけの e2e」）を最大8台に、かかる時間がそろうように分けて同時に走らせます（1台あたりテストは1分あまり）。ブラウザはキャッシュします。失敗したときは Playwright のレポートと `.artifacts/` の画像を残し、失敗したテストはコミットの注釈にも出ます。1つ目はビルドの大きさも上限と比べ（`npm run size`）、表を実行のサマリーに出します |
| `ci` の deploy nyandoku-dev / deploy nyandoku-stg | `main` で checks と e2e が通ったあと | https://nyandoku-dev.deed.page/ と https://nyandoku-stg.deed.page/ へ、別々の runner で同時に |
| `release prod` | 上の時刻と、Actions の「Run workflow」 | ステージングのコミットが本番と違い、その `ci` が通っているときだけ、https://nyandoku.deed.page/ へ出す |

Actions が止まっていた（利用上限など）あとは、止まっている間の push の `ci` は動かないまま失敗（×）で残ります。再開したあとに新しい push が無ければ、Actions の `ci` →「Run workflow」で `main` を選ぶと、先頭のコミットを検査して開発とステージングへ出します。本番はそのあと `release prod` を「Run workflow」で（または次の時刻に自動で）。

同じブランチに新しい push が来たら、`main` 以外では古い `ci` を取り消します。`main` はコミットごとに `ci` が並んで走り、前の push の e2e が終わるのを待ちません。

`*.md`・`docs/screenshots/`・`docs/*.png`・`.claude/` だけを変えた push では `ci` は走りません（サイトに入らないため）。

公開（deploy の2つ）は、`main` の先頭のコミットの実行だけが出します。古いコミットの実行は、先頭に任せる旨の注記を残して緑で終わります（cancelled にはしません。取り消しの×印は壊れたように見えるため）。遅れて終わった古いコミットが、もう出ている新しいコミットを上書きすることもありません（`deploy-site.ts` が `release.json` の sha と見比べて飛ばします）。

出したあとは毎回（開発・ステージング・本番とも、`deploy-site.ts` の中で）、公開先を Chrome で初めての人と同じように開きます（`scripts/smoke-live.ts`）。ホームが出る、問題が開く（遅れて読む問題パックが届く）、Service Worker が登録されて入る途中で壊れない（公開直後は2 MB の取り込みに1分以上かかることがあるので、動き出すまでは45秒で待つのをやめます）、スクリプトのエラー・失敗した通信・4xx/5xx が無い、を確かめ、だめならその公開の job が赤くなり、注記に中身が出ます。e2e の vite preview と deed.page では配り方（ヘッダーやパス）が違うので、そこでしか出ない壊れ方をここで拾います。別のコミットの公開と重なった場合に備え、落ちたら30秒おいて1回だけやり直します。集計は自動操作のブラウザを数えないので、この確認は数に入りません。

deed.page の無料プランは、1つのサイトにつき1時間に12回までしか公開できません。何本ものセッションが続けて push しても上限に当たらないよう、CI の公開（`deploy-site.ts --latest-only`）は次のように動きます。

- 30秒待ってから、`main` の先頭がまだ自分のコミットかを見る。先へ進んでいたら（文書だけの変更は数えない）、公開を先頭の `ci` に任せてすぐ終わる（その間の変更も含めて出る）。先頭の検査を待つと、push のたびに runner の時間を数分ずつ使い、Actions の利用上限に当たったため。先頭が落ちたら、次に通る push まで公開先はそのまま。
- それでも上限に当たって HTTP 429 が返ったら、サーバーが言う秒数だけ待って出し直す。待つのは合わせて20分まで。

`release prod` の本番への公開も、429 なら同じように待って出し直します。
### 変えたところだけの e2e

`ci` の plan（数秒）が、その push で壊れうる e2e だけを選びます（`scripts/ci-plan.ts` と `scripts/affected.ts`。手元の `npm run prepush` も同じ選び方）。選んだものと理由は実行のサマリーに出ます。

- 比べる相手は、`main` で最後に `ci` が通ったコミットです。前の push が落ちていれば、その分の変更もまとめて選びます。見つからないときは全部走ります。
- アプリの import をたどり、変えたファイルを使う画面を決め、その画面を開く e2e を選びます。全画面の検査（layout-sweep・a11y）は、その画面の場面だけ開きます。アプリを変えたら、1問を最後まで解く `play.spec.ts` は必ず走ります。
- `src/App.tsx`・`src/index.css`・保存・ビルドの設定・`package.json` など、どの画面にも響くものは全部走ります。どこで使うかわからないファイルも同じです。
- リリースノートと問題データは中身の追加なので、それを並べる画面と1問を解く確認だけにします。
- lint・型・単体テスト・`npm run check`・ビルドの大きさは、速いので毎回すべて走ります。
- 毎日3時（日本時間）と、Actions の「Run workflow」では、全部の e2e が走ります。夜の実行は公開しません。夜に落ちたら、次に夜の実行か Run workflow が通るまで push でも全部走り、そのコミットは本番に昇格しません。

## 公開リポジトリとしての守り

リポジトリは公開しています（2026-12-07 から。Actions の時間が無料になるため）。外の人が公開先へ出せないよう、次のようにしています。

- 公開（開発・ステージング・本番）は、`main` への push、Actions の「Run workflow」、`release prod` の時刻でだけ動きます。どれも書き込み権限のある人しか起こせません。`pull_request_target` は使いません。
- pull request の `ci` は検査と e2e だけで、`DEED_PAGE_TOKEN` は渡りません（GitHub は fork からの pull request にシークレットを渡しません）。その job は `.git` にトークンを残しません（`persist-credentials: false`）。外の人の pull request は、承認するまで Actions が動きません（Settings → Actions → General）。
- 公開の job は `github.repository == 'ytnk531/nyandoku'` のときだけ動くので、fork の Actions では何もしません。
