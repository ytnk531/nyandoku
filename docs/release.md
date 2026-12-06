# リリース

にゃんどくは3つの公開先を分けます。公開の本体は GitHub の https://github.com/ytnk531/nyandoku です。`main` への push と pull request で検査が走り、`main` で検査が通ったあと開発とステージングへ出します。

| 環境 | URL | いつ出るか |
| --- | --- | --- |
| 開発 | https://nyandoku-dev.deed.page/ | `main` で検査が通ったあと。画面右上に DEV |
| ステージング | https://nyandoku-stg.deed.page/ | `main` で検査が通ったあと。画面右上に STG |
| 本番 | https://nyandoku.deed.page/ | 1日10回、その時点のステージングを昇格。印は出さない |

開発のクリア演出は <https://nyandoku-stg.deed.page/?demo=clear> で、通常と超難問を切り替えて「もう一度」で再生できます。表情の見本は <https://nyandoku-stg.deed.page/?demo=faces> です。

保存キーと Service Worker のキャッシュ名は環境ごとに違います。いまの保存キーは `nyandoku-save-v3` です。以前の `nyandoku-save-v2` は移行の控えとして残し、消しません。開発は `nyandoku-dev-`、ステージングは `nyandoku-stg-` で始まります。サイトのホストも別なので、端末の中では混ざりません。形の詳細は `docs/save-data.md` です。

ページ本体（HTML）は Service Worker でもネットワークを先に取りに行き、つながらないときだけ手元に控えた `index.html` を返します。なので公開のあとは、再読み込みすれば新しい版が開きます。HTML を控えから先に返すと、新しい Service Worker が裏で入り終わるまで古い版のままになるためです。開いたままのタブやホーム画面のアプリでも、前に戻ったときと30分おきに新しい版を確かめます。

開発とステージングは、帯を見比べられるように全レベルが最初から開きます。レベル一覧には難しさ、解きごたえ、ソルバーの段が出て、番号かスライダーで飛びます。この印と全開放は `VITE_UNLOCK_ALL` を付けた `build:dev` と `build:stg` だけです。本番の `npm run build` には付けないので、解放は最初の10問と、クリアごとに5問のままです。分布は `docs/difficulty-bands.md` です。

## 自動で本番へ出す時刻（日本時間）

8:00 から 23:00 まで、100分おきに10回です。GitHub Actions の cron は UTC なので、次の3本です。

| 日本時間 | UTC |
| --- | --- |
| 8:00、13:00、18:00、23:00 | 23:00、4:00、9:00、14:00 |
| 9:40、14:40、19:40 | 0:40、5:40、10:40 |
| 11:20、16:20、21:20 | 2:20、7:20、12:20 |

ステージングの `release.json` と本番の `release.json` の git の sha が同じなら、何もしません。違うときは、そのステージングの sha をチェックアウトし、`npm run check` と e2e をもう一度通してから本番へ出します。ステージングのビルドをそのままコピーはしません。DEV や STG の印と、保存キーの違いが本番に入らないようにするためです。昇格は `nyandoku-release-prod` のひとつだけが同時に走り、重なった回は待ちます。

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

`Release-Note` の値は `docs/release-notes/<id>.json` のファイル名です。同じ id を `src/release/notes.ts` からアプリへ渡します。初回に開いたとき、「新しくなったこと」としてその文章を出します。

ノートを足すときは、JSON を置いて `src/release/notes.ts` の末尾に足すだけです。e2e と `visual-check` は `e2e/seen.ts` の `skipIntros()` で最新のノートを既読にするので、テストの書き換えは要りません。

どちらかが欠けていると `scripts/release-gate.ts` が失敗し、本番への昇格は止まります。`Experience-Change` の無いコミットは止めません。

## GitHub Actions

| ワークフロー | いつ | すること |
| --- | --- | --- |
| `ci` の checks | push と pull request | `npm run lint`、`npm run typecheck`、`npm test`、`npm run check` |
| `ci` の e2e | push と pull request（checks と並列） | Playwright の Chromium で `npm run test:e2e` を2つに分けて同時に走らせます（`--shard`）。ブラウザはキャッシュします。失敗したときは Playwright のレポートと `.artifacts/` の画像を残し、失敗したテストはコミットの注釈にも出ます |
| `ci` の deploy dev | `main` で checks と e2e が通ったあと | https://nyandoku-dev.deed.page/ |
| `ci` の deploy staging | `main` で checks と e2e が通ったあと | https://nyandoku-stg.deed.page/ |
| `release prod` | 上の時刻と、Actions の「Run workflow」 | ステージングのコミットが本番と違うときだけ、検査をもう一度通して https://nyandoku.deed.page/ へ出す |

同じブランチに新しい push が来たら、`main` 以外では古い `ci` を取り消します。`main` はコミットごとに `ci` が並んで走り、前の push の e2e が終わるのを待ちません。

公開（deploy dev と deploy staging）だけは、サイトごとに1つずつ順番に走ります。順番待ちの公開があるところへさらに新しいコミットの公開が来たら、待っていた方は取り消され（その `ci` は cancelled と出ます）、新しい方が出ます。新しい方は古い方を含むので、取りこぼしはありません。遅れて終わった古いコミットが、もう出ている新しいコミットを上書きすることもありません（`deploy-site.ts --skip-if-older` が `release.json` の sha と見比べて飛ばします）。

## 本番に出す（手動）

開発のテーマがひと区切りついて品質を確かめたら、次の時刻を待たずに本番へ出します。人でも Claude のセッションでも同じ手順です。

1. 出したいコミットを `main` に push し、そのコミットの `ci` が緑で終わるのを待つ。deploy staging まで終わると、ステージングの `release.json` がそのコミットになる。後から来たコミットに公開を譲って cancelled になったときは、その後のコミットの `ci` が緑になれば、そちらが自分の変更を含んで出ています。
2. `release prod` を手で起動する。
   - ブラウザ: https://github.com/ytnk531/nyandoku/actions/workflows/release.yml の「Run workflow」→ `main`。
   - コマンド: `gh api -X POST repos/ytnk531/nyandoku/actions/workflows/release.yml/dispatches -f ref=main`
3. 終わるのを待って結果を見る。
   - `gh api "repos/ytnk531/nyandoku/actions/workflows/release.yml/runs?per_page=1" --jq '.workflow_runs[0] | {status, conclusion, html_url}'`
   - 緑なら https://nyandoku.deed.page/ がそのコミットです。ジョブのログの `promote <sha>` で、どのコミットを出したか分かります。`no change` なら、本番はもうステージングと同じでした。
4. 赤なら、ログで止まった段を見る。`release-gate.ts` で止まったら、体験の変わるコミットに `Release-Note` が足りません（上の「大きく変わる変更」）。check か e2e で止まったら、直して 1 からやり直します。

`release prod` が出すのは、そのときステージングに載っているコミットです。`main` の先頭ではありません。ステージングへの公開が終わる前に起動すると、ひとつ前のコミットが出ます。クラウドのセッションからは `*.deed.page` に届かないので、公開の確認は Actions の結果で行います。

## 所有者がやること

履歴は SHA-1 です。GitHub のリポジトリも SHA-1 のままにしてください。SHA-256 で作り直すと、この履歴は push できません。ハッシュアルゴリズムは作成後に変えられません。https://github.com/ytnk531/nyandoku は Private、SHA-1、デフォルトブランチ `main` です。

deed.page へ出すには、サイト所有者のトークンが要ります。トークンはリポジトリに置きません。`DEED_PAGE_TOKEN` は https://github.com/ytnk531/nyandoku/settings/secrets/actions に入っています。入れ直すときは「New repository secret」で同じ名前を上書きします。トークンは一度しか表示されないので、失うと今の URL を更新できません。

トークンが無いあいだ、開発・ステージング・本番の公開ジョブは失敗せず、緑のまま通知を出して飛ばします。入ったあとの `main` への push から、開発とステージングは自動で出ます。

本番は上の時刻に、ステージングと違うときだけ昇格します。手動で出すときは「Actions」の `release prod` から「Run workflow」です。
