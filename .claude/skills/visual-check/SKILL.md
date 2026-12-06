---
name: visual-check
description: 画面の見た目に関わる変更（src/components、src/index.css、レイアウト・サイズ・位置・absolute/translate）をしたら、コミット前に必ず使う。スマホ〜PCの複数サイズで重なり・はみ出しを機械チェックし、スクリーンショットを自分の目で見る。
---

# 見た目チェック

にゃんどくでは「スマホ幅では平気だが PC 幅で重なる」系の位置ずれがよく起きる。
原因の多くは、`absolute` や `translate` で他の部品の上に重ねて置いた要素が、幅に比例して大きくなること。
1つのサイズで見ただけでは気づけないので、UI を触ったら次の3つを毎回やる。

## 1. 重なりの機械チェック（必須）

```bash
npx playwright test e2e/layout.spec.ts
```

360×640 から 1920×1080 までの6サイズ × 通常/ハード/超難問で、
にぼし → ルール → ネコの色 → 盤面 が上から順に並び、互いに重ならず、画面外にはみ出さないことを確かめる。
CI でも走る。新しく画面の上下に並ぶ部品を足したら、`e2e/layout.spec.ts` の `boxes()` にも足す。

クラウド環境では Playwright の Chromium をダウンロードできないので、
`launchOptions.executablePath: "/usr/bin/google-chrome"` を足した一時 config で走らせる。

## 2. スクリーンショットを見る（必須）

```bash
npm run build && npm run visual-check
```

`.visual-check/` に 5サイズ × 3難易度 のPNGができる（gitignore 済み）。
Read で最低でも `phone-s-360x640`、`tablet-768x1024`、`desktop-l-1920x1080` を開き、次を見る:

- 部品同士の重なり、はみ出し、切れた文字、不自然に大きい/小さい余白
- 変更した部品が、狙った位置に、どのサイズでも同じ関係で並んでいるか

機械チェックが通っても、見て変なら直す。直したら 1 と 2 をやり直す。

## 3. 報告

見たサイズと、気になった点（なければ「なし」）を報告に書く。

## 注意

- 部品は通常のフロー（flex / grid の行）に置き、自分の高さを持たせる。`absolute` と負のオフセットや `translate` で他の部品に食い込ませる作りは、サイズが変わると必ずずれる。余白の微調整で直そうとせず、構造を直す。
- `npm run test:e2e` は `docs/screenshots/*.png` を、`npm run check` は `docs/scores-*.png` を書き換える。コミット前に `git checkout -- docs/` で戻す。
