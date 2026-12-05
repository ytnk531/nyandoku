# リリース

にゃんどくは3つの公開先を分けます。公開の本体は GitHub の https://github.com/ytnk531/nyandoku です。`main` への push と pull request で検査が走り、`main` で検査が通ったあと開発とステージングへ出します。

| 環境 | URL | いつ出るか |
| --- | --- | --- |
| 開発 | https://nyandoku-dev.deed.page/ | `main` で検査が通ったあと。画面右上に DEV |
| ステージング | https://nyandoku-stg.deed.page/ | `main` で検査が通ったあと。画面右上に STG |
| 本番 | https://nyandoku.deed.page/ | 1日10回、その時点のステージングを昇格。印は出さない |

開発のクリア演出は <https://nyandoku-stg.deed.page/?demo=clear> で、通常と超難問を切り替えて「もう一度」で再生できます。表情の見本は <https://nyandoku-stg.deed.page/?demo=faces> です。

保存キーと Service Worker のキャッシュ名は環境ごとに違います。いまの保存キーは `nyandoku-save-v3` です。以前の `nyandoku-save-v2` は移行の控えとして残し、消しません。開発は `nyandoku-dev-`、ステージングは `nyandoku-stg-` で始まります。サイトのホストも別なので、端末の中では混ざりません。形の詳細は `docs/save-data.md` です。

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

どちらかが欠けていると `scripts/release-gate.ts` が失敗し、本番への昇格は止まります。`Experience-Change` の無いコミットは止めません。

## GitHub Actions

| ワークフロー | いつ | すること |
| --- | --- | --- |
| `ci` | push と pull request | `npm ci`、`npm run lint`、`npm test`、Playwright の Chromium、`npm run check`、`npm run test:e2e`。依存とブラウザはキャッシュします。失敗したときは Playwright のレポートを残します |
| `ci` の deploy dev | `main` で検査が通ったあと | https://nyandoku-dev.deed.page/ |
| `ci` の deploy staging | `main` で検査が通ったあと | https://nyandoku-stg.deed.page/ |
| `release prod` | 上の時刻と、Actions の「Run workflow」 | ステージングのコミットが本番と違うときだけ、検査をもう一度通して https://nyandoku.deed.page/ へ出す |

## 所有者がやること

履歴は SHA-1 です。GitHub のリポジトリも SHA-1 のままにしてください。SHA-256 で作り直すと、この履歴は push できません。ハッシュアルゴリズムは作成後に変えられません。https://github.com/ytnk531/nyandoku は Private、SHA-1、デフォルトブランチ `main` です。

deed.page へ出すには、サイト所有者のトークンが要ります。トークンはリポジトリに置きません。`DEED_PAGE_TOKEN` は https://github.com/ytnk531/nyandoku/settings/secrets/actions に入っています。入れ直すときは「New repository secret」で同じ名前を上書きします。トークンは一度しか表示されないので、失うと今の URL を更新できません。

トークンが無いあいだ、開発・ステージング・本番の公開ジョブは失敗せず、緑のまま通知を出して飛ばします。入ったあとの `main` への push から、開発とステージングは自動で出ます。

本番は上の時刻に、ステージングと違うときだけ昇格します。手動で出すときは「Actions」の `release prod` から「Run workflow」です。
