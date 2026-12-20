# 同意制の匿名集計

本当の遊ぶ時間（KPI、docs/kpi.md）と、難しさの予測（src/game/playtime.ts・humanEffort）が合っているかを確かめるための集計。ゆうだいさんの判断（2026-12-06）で入れた。

## 何を送るか

同意した人の端末からだけ、GoatCounter に次の「イベント」を送る（src/stats.ts）。

| パス | いつ |
| --- | --- |
| `/level/023/k3x9ab/start` | はしごのレベルの挑戦を始めた（新しい挑戦のとき1回） |
| `/level/023/k3x9ab/clear/3-5m` | クリアした。時間は幅（0-1, 1-2, 2-3, 3-5, 5-7, 7-10, 10-15, 15-20, 20-30, 30-40, 40m+） |
| `/level/023/k3x9ab/stall/1-2m` | クリアといっしょに。その挑戦で、新しい正しいねこを置かずにいちばん長く手が止まった時間（ゲーム内の時間。ヒントでも数え直す）。幅はクリア時間と同じ。はしごのレベルだけ |
| `/level/023/k3x9ab/rate/good` | クリアのあとに評価（good / ok / bad）を押した。押し直すとまた送る。はしごのレベルだけ |
| `/level/023/k3x9ab/over` | 煮干しが切れた |
| `/level/023/k3x9ab/hint` | ヒントを使った |
| `/daily/start`・`/daily/clear/<幅>` | 今日の1問 |
| `/app/open/day-3-6` | 1日1回、開いた。はじめて遊んだ日から何日目かの幅（day-0, 1, 2, 3-6, 7-13, 14-29, 30+） |

`023` はその時点のはしごの番号、`k3x9ab` は盤そのものの短い印（src/game/board-key.ts、catalog の hash から作る）。並べ替えや作り直しのあとも、盤ごとに数えられる。人の印ではない。

送らないもの: 名前、盤面、正確な時間、端末を見分ける番号、セーブデータ。リクエストは cookie なし・リファラなし（`fetch` の `no-cors`・`credentials: omit`・`referrerPolicy: no-referrer`）。GoatCounter は受け取ったリクエストからブラウザの種類・OS・画面の大きさ・国と地域を読み、できごとといっしょに記録する。2026-12-20 から、サイトの設定で「Individual pageviews」をオンにした（ゆうだいさんの判断）。1件ずつの記録が残るので、CSV の書き出しで OS ごと（Android を外すなど）や同じ訪問（GoatCounter のセッション、最長8時間、人の印ではない）の中で比べられる。これは同意の説明に書いてある。

## いつ聞くか

- ビルドに `VITE_STATS_SITE`（例 `https://nyandoku.goatcounter.com`）があるときだけ。無ければ聞かず、設定にも出ず、何も送らない。
- ホームで、3面クリアしたあと1回だけ（遊び方・お知らせ・設定・ねこ部屋が開いていないとき）。答えは `<prefix>-stats-consent`（yes / no）。Escape は「協力しない」。
- 設定の「遊び方の集計に協力」でいつでも切り替えられる。
- 自動操作のブラウザ（`navigator.webdriver`）からは聞かず、送らない。e2e も同じ。

## 有効にする手順

1. サイトは https://nyandoku.goatcounter.com （2026-12-07 作成）。本番のビルド（release.yml）はこれを既定で使う。
2. 別のサイトに替えるときは、GitHub のリポジトリの Settings → Secrets and variables → Actions → Variables に `STATS_SITE` = `https://<コード>.goatcounter.com` を足す（既定より優先）。
3. 次の `release prod` から本番に入る（release.yml が e2e のビルドに渡し、そのビルドを出す）。CSP の connect-src にもその origin が入る。

開発版・ステージングには渡さない（本番の数だけを見る）。

## 読み方

- レベル l にたどり着く割合 ≈ `/level/l/start` の訪問者数 ÷ `/level/001/start` の訪問者数。
- 1面の時間 ≈ `/level/l/clear/*` の幅の分布。予測（docs/kpi-model.md）と比べて、humanEffort の係数を直す。
- いちばん長い探し ≈ `/level/l/stall/*` の幅の分布。難しさのモデルの「いちばん長い探し」（`huntSearchTimes` の最大）と1面全体の探索時間の、どちらに近いかを見る。行き詰まりでヒントが光るまでの時間（src/game/stuck.ts）の、探索時間1あたりの秒もここから合わせる。
- 好かれ方 ≈ `/level/l/rate/*` の (good − bad) ÷ 数。楽しさの点数（ねこ心拍、`level-scores.json` の fun）を人の評価で確かめられる、ただ1つの数。
- クリアせずにやめた挑戦 ≈ start − clear − over。
- 戻ってくる人 ≈ `/app/open/day-*` の幅ごとの数。

`npx tsx scripts/stats-report.ts <GoatCounter の CSV 書き出し>` が、上の数をレベルごとの表にし、予測との比を出し、秒 ≈ a·尺度 + b·置くねこの数 + c·マスの数 を searchTime と humanEffort の両方で当てはめて、どちらの難しさの尺度が実際の解く時間をよく説明するかを誤差で比べる。続けて、いちばん長く手が止まった時間（stall）とモデルのいちばん長い探し・1面全体の探索時間との順位相関と、探索時間1あたりの秒を出す。最後に、評価の好かれ方とねこ心拍の順位相関と、いちばん好かれていない面を出す。CSV は GoatCounter の Settings → Export、または API `POST /api/v0/export` で取れる。
