# にゃんどく

スマホ向けのねこロジックパズル（React + Vite + Tailwind）。説明は README.md、公開の流れは docs/release.md。

## 確認

- `npm run verify` が CI と同じ一式（lint → typecheck → test → check → e2e → size）。個別に回すなら下の表。
- push の前は `npm run prepush`（1〜3分）。lint・警告の上限・typecheck・test・check・まだ push していないコミットのリリースノートを同時に回し（check は問題か採点を変えたときだけ）、そのあと変更に関わる e2e と size を回す。どれが走るかは `npm run prepush -- --list`。関わる e2e が多いとき（全画面に響く変更）は手元では主なものだけ回し、残りは CI に任せる。全部回すなら `-- --all`。
- 変更に関わる e2e は `scripts/affected.ts` が選ぶ（prepush と CI で同じ）。import をたどり、変えたファイルを画面に出す e2e と、全画面の検査（layout-sweep・a11y）で開く画面を決める。`src/App.tsx`・`src/index.css`・`package.json` など全画面に響くものと、どこで使うかわからないファイルは全部走る。CI は毎晩3時に全部回し、選び漏れを拾う（docs/release.md）。
- 全画面の検査を一部の画面だけ回すなら `E2E_SCENES=設定 npx playwright test e2e/layout-sweep.spec.ts`（名前は `scripts/affected.ts` の `ON_SCREEN`、複数は改行で区切る）。
- 画面の見た目に関わる変更をしたら、コミット前に `visual-check` スキル（`.claude/skills/visual-check/SKILL.md`）の手順で、複数サイズの重なりチェックとスクリーンショット確認を必ずやる。PC 幅での位置ずれが繰り返し起きている。

| コマンド | 何を見るか | 目安 |
| --- | --- | --- |
| `npm run lint` | oxlint のエラーだけ（CI を落とすもの）。警告も見るなら `npm run lint:warnings` | 1秒 |
| `npm run lint:ratchet` | oxlint の警告の数が package.json の上限を超えないか（CI で走る）。警告は増やさない。直して減ったら、同じコミットで上限の数も下げる | 1秒 |
| `npm run typecheck` | `tsc -b`。src に加えて scripts / tests / e2e も型を見る（`tsconfig.tools.json`） | 数秒 |
| `npm test` | vitest | 12秒 |
| `npm run check` | 問題パックの難しさ・楽しさの並び（8つの向きで解くので重め） | 8秒 |
| `npx playwright test e2e/layout.spec.ts e2e/layout-sweep.spec.ts` | 全画面・ダイアログを 280〜1920 幅で、文字やボタンの重なり・はみ出し・文字が自分の枠からはみ出すこと、PC 幅で部品が中央の列からずれないか、画面の数字を全部長く（最低5桁）しても崩れないかを機械で見る | 1分 |
| `npm run size` | ビルド済みの dist の大きさ（gzip）を上限と比べる。入口のチャンクは 178 kB まで。CI の e2e（1つ目）でも走り、表は実行のサマリーに出る。入口に何が入っているかは `npm run size:why`（ファイル・パッケージごとの内訳） | 1秒 |
| `npm run test:e2e` | ビルドして Playwright。1ファイルだけなら `npx playwright test e2e/layout.spec.ts` | 1分強 |

## クラウドのセッションで

- Playwright の CDN は塞がれているが、`playwright.config.ts`（`npm run visual-check` の `playwright.visual.config.ts` も）は自分の Chromium が無ければ `/usr/bin/google-chrome` を使う（`e2e/chrome.ts`）。一時 config は要らない。別のブラウザは `CHROME_PATH` で。
- e2e の Chrome は `e2e/fonts.conf` のフォント（DejaVu Sans と WenQuanYi Zen Hei、Inter は使わない）で描く。クラウドの画像は Inter を優先し CI には無いので、それを揃えないと手元で収まった文字が CI で切れる。
- e2e と `npm run check` の画像は `.artifacts/`（gitignore 済み）に出る。`docs/` は書き換わらない。README や docs の画像を撮り直すときだけ `npm run docs:images` を回し、その差分をコミットする。
- `*.deed.page` へはクラウドから届かない。公開の状態は GitHub Actions の実行結果で見る（docs/release.md の「本番に出す」）。

## ハマりどころ

- oxlint の `rules-of-hooks` は、`use` で始まる名前（引数の `use` も）を React の hook とみなす。hook でない関数や引数に `use...` という名前を付けない。
- tsconfig はすべて `noUncheckedIndexedAccess`。配列やレコードを添字で読むと `T | undefined` になるので、`?.` や存在チェックで受ける（範囲内と分かっているときだけ `!`）。
- `npm run build` も `tsc -b` を通すので、tests や e2e の型エラーでもビルドが落ちる。
- CI の e2e は落ちたテストを1回だけやり直す。やり直しで通ったテストは実行のサマリーに flaky と出るので、見かけたら直す（ダイアログが出る前にキーを押す、消えかけの要素を押す、などが多い）。手元で再現するなら `taskset -c 0,1 npx playwright test --workers=2 --repeat-each=2 --retries=0`。
- 画面やダイアログ（`ui/sheet` を使う部品）を足したら、`e2e/scenes.ts` に開き方を1つ足し、`covers` にルート名（`route:home`）か部品名を書く。全画面の重なり検査と axe がそれを開く。書き忘れると `tests/scenes.test.ts` が落ちる。場面の名前の始まりと、その画面に出る部品は `scripts/affected.ts` の `ON_SCREEN` にも書く（無いと `tests/affected.test.ts` か layout-sweep が落ちる）。e2e のビルドには届かない集計先（`https://stats.invalid`）が入るので、設定の集計の行と集計のおたずねも検査に出る。
- 画面に出す数字は、遊び込むと長くなる（ポイントは5桁）。重なり検査は全部の数字を長くしても見る（`e2e/long-values.ts`）。長くならない数字にだけ `data-digits="2"`（上限の桁）か `data-digits="shipped"`（レベル番号などアプリのデータ）を付ける。
- e2e で遊び方・新しくなったことを出さずに始めたいときは `e2e/seen.ts` の `skipIntros(page)`。保存キーやノートの id を直書きしない。
- `src/release/notes.ts` の JSON は `with { type: "json" }` 付きで読む。付けないと Playwright（Node）から読めない。
- プレイヤーに見えるレベル番号と章は `src/data/ladder.json`（1本のはしご）。問題パックを作り直したら `npx tsx scripts/build-ladder.ts` を回す（古いままだと tests/ladder.test.ts が落ちる）。問題の ID（`normal-12` など）は保存データのキーなので変えない。e2e で問題の見出しを確かめるときは `helpers.ts` の `levelTitle` / `stepOf` を使う。

## コミットと公開

- `main` へ直接 push してよい。push すると CI（checks と、変更に関わる e2e が最大6つに分かれて並列、合わせて2〜4分）→ 通れば開発とステージングへ同時に自動で出る。
- 体験が大きく変わるコミットには `Experience-Change: yes` と `Release-Note: <id>` の2行が要る（docs/release.md）。無いと本番への昇格が止まる。
- 本番は1日10回ステージングから自動で昇格する。テーマがひと区切りついて品質を確かめたら、手動でも出せる（docs/release.md の「本番に出す」）。
