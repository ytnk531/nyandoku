# 問題生成の品評会

種は 20261206。各方法は難易度ごとに 8 秒。盤面は現状の大きさに合わせ、通常 8×8、ハード 9×9、超難問 11×11 で比べた。点は高いほどよい。合格は、1・2マスの領域がなく、4マス以下の直線領域がなく、開始時の即決がゼロで、仮置きなしに確定するねこが上限以下（通常・ハードは半数以下、超難問は3匹以下）、そして通常・ハードは1段以上、超難問は2段の仮置きが要ること。

1・2マスの数は「ひと目で決まる塊」の指標。即決は、単純規則だけで開始直後に置けるねこの数。

## 考え方

- **grow** — 現行。ねこを先に置き、領域をランダムに伸ばして、答えが一つの盤面だけ残す。
- **blob** — 領域をかたまりに伸ばす。細い直線より、まとまった色を優先する。
- **stall** — 別解を壊したあと、単純規則で最初に決まる色へマスを足し、そこで手が止まるようにする。
- **anneal** — 別解を壊した盤面の境界を動かし、即決が減る方向だけ残す山登り。
- **blend** — かたまりに伸ばし、即決した色へマスを足し、そのあと境界を少し登る。
- **craft** — 領域を最小サイズまで戻してから、単純規則で止まる境界だけを残す。超難問では、もう一段の仮置きが要るまで境界を動かす。

人間らしい解き手は、人が使う順（1マスに決まる、線がそろう、隣を消す、そのあと仮置き）に手を進め、手の重みを足す。仮置きは一段9、その中のもう一段はさらに6を足す。これが主な難しさの点数（表の「人間」）です。

本家の問題データはこのリポジトリにない。参考にできるのは画面の画像だけで、指標の分布は並べられない。代わりに、いま入っている問題の6問目以降を同じ指標で測った。

## ラウンド1

| 方法 | 難易度 | 試行 | 成立 | 合格 | 秒あたり | 即決 | 仮置きなし | 1・2マス | 短い直線 | 人間 | 段 | 多様性 | 点 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| grow | normal | 20001 | 2 | 0 | 0.42 | 7.0 | 7.0 | 0.0 | 1.0 | 70 | singles | 1.00 | -182.8 |
| grow | hard | 20001 | 4 | 0 | 0.57 | 0.3 | 7.0 | 0.0 | 1.0 | 184 | lock | 1.00 | 0.3 |
| grow | ultra | 8481 | 0 | 0 | 0.00 | 0.0 | 0.0 | 0.0 | 0.0 | 0 | — | 0.00 | 0.0 |
| blob | normal | 20001 | 2 | 0 | 0.35 | 7.0 | 7.0 | 0.0 | 1.0 | 70 | singles | 1.00 | -182.9 |
| blob | hard | 18306 | 1 | 0 | 0.13 | 1.0 | 3.0 | 0.0 | 1.0 | 212 | contra | 1.00 | -3.4 |
| blob | ultra | 8007 | 0 | 0 | 0.00 | 0.0 | 0.0 | 0.0 | 0.0 | 0 | — | 0.00 | 0.0 |
| stall | normal | 9274 | 2964 | 0 | 370.50 | 1.3 | 4.9 | 1.8 | 2.0 | 155 | lock | 1.00 | 304.9 |
| stall | hard | 3932 | 541 | 0 | 67.63 | 0.0 | 3.6 | 1.9 | 2.0 | 224 | contra | 1.00 | 43.3 |
| stall | ultra | 382 | 12 | 0 | 1.48 | 1.1 | 4.3 | 2.9 | 2.4 | 320 | contra | 1.00 | -64.0 |
| anneal | normal | 8260 | 2642 | 0 | 330.17 | 2.1 | 5.8 | 1.8 | 1.1 | 129 | lock | 1.00 | 243.9 |
| anneal | hard | 3796 | 526 | 0 | 65.75 | 1.1 | 5.3 | 2.0 | 1.6 | 185 | contra | 1.00 | 4.0 |
| anneal | ultra | 382 | 12 | 0 | 1.44 | 1.4 | 5.6 | 2.8 | 2.1 | 297 | contra | 1.00 | -72.7 |
| 現行 | normal | 8 | 8 | 0 | 0.00 | 1.6 | 3.3 | 2.4 | 1.9 | 110 | contra | 1.00 | -87.1 |
| 現行 | hard | 8 | 8 | 0 | 0.00 | 1.9 | 3.5 | 3.1 | 2.3 | 157 | contra | 1.00 | -106.3 |
| 現行 | ultra | 8 | 8 | 0 | 0.00 | 0.9 | 0.9 | 1.6 | 1.0 | 474 | nested | 1.00 | 6.3 |

合計点: grow -182.5、blob -186.3、stall 284.2、anneal 175.2。

このラウンドの勝者は **stall**。

## ラウンド2

勝者 stall と次点 anneal に、両方の手順を足した blend を同じ予算でもう一度比べた。

| 方法 | 難易度 | 試行 | 成立 | 合格 | 秒あたり | 即決 | 仮置きなし | 1・2マス | 短い直線 | 人間 | 段 | 多様性 | 点 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| stall | normal | 9406 | 2988 | 0 | 373.50 | 0.1 | 4.0 | 1.6 | 2.0 | 167 | contra | 1.00 | 342.8 |
| stall | hard | 3851 | 519 | 0 | 64.85 | 2.4 | 5.6 | 1.1 | 1.8 | 157 | contra | 1.00 | -16.3 |
| stall | ultra | 369 | 20 | 0 | 2.50 | 1.1 | 4.3 | 3.0 | 3.0 | 409 | contra | 1.00 | -59.2 |
| anneal | normal | 8048 | 2553 | 0 | 319.13 | 0.9 | 4.5 | 1.6 | 1.4 | 148 | contra | 1.00 | 270.8 |
| anneal | hard | 3769 | 505 | 0 | 63.09 | 2.6 | 5.6 | 0.9 | 1.1 | 152 | contra | 1.00 | -15.0 |
| anneal | ultra | 364 | 20 | 0 | 2.50 | 2.6 | 4.6 | 3.1 | 2.4 | 326 | contra | 1.00 | -105.7 |
| blend | normal | 6779 | 2957 | 0 | 369.63 | 0.8 | 5.4 | 1.3 | 1.9 | 155 | contra | 1.00 | 326.1 |
| blend | hard | 3200 | 724 | 0 | 90.50 | 1.6 | 5.6 | 0.9 | 1.0 | 176 | lock | 1.00 | 41.4 |
| blend | ultra | 276 | 30 | 0 | 3.75 | 0.3 | 2.9 | 2.3 | 2.8 | 410 | contra | 1.00 | -14.9 |

合計点: stall 267.2、anneal 150.1、blend 352.7。

ラウンド2の勝者は **blend**。前回の勝者 stall の合計は 267.2、blend は 352.7。

## ラウンド3

合格しない問題を大量に出すと、秒あたりの点だけで勝ってしまう。このラウンドは秒あたりを 4 で頭打ちにし、合格率を主な点にした。blend の領域の直しに、最小サイズへ戻す手順と、超難問ではもう一段の仮置きが要るまで境界を動かす手順を足したのが craft。

| 方法 | 難易度 | 試行 | 成立 | 合格 | 秒あたり | 即決 | 仮置きなし | 1・2マス | 短い直線 | 人間 | 段 | 多様性 | 点 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| blend | normal | 6991 | 2999 | 1 | 374.88 | 3.3 | 3.4 | 1.3 | 0.9 | 102 | contra | 1.00 | -69.7 |
| blend | hard | 3571 | 743 | 0 | 92.86 | 1.1 | 4.5 | 1.0 | 2.0 | 187 | contra | 1.00 | -38.3 |
| blend | ultra | 323 | 25 | 0 | 3.09 | 1.3 | 3.3 | 2.8 | 2.5 | 324 | contra | 1.00 | -60.4 |
| craft | normal | 6977 | 1279 | 8 | 159.88 | 0.0 | 0.8 | 0.0 | 0.0 | 140 | contra | 1.00 | 231.2 |
| craft | hard | 3430 | 278 | 8 | 34.75 | 0.0 | 0.3 | 0.0 | 0.0 | 200 | contra | 1.00 | 240.2 |
| craft | ultra | 260 | 1 | 1 | 0.12 | 0.0 | 0.0 | 0.0 | 0.0 | 552 | nested | 1.00 | 281.1 |

合計点: blend -168.4、craft 752.5。

ラウンド3の勝者は **craft**。前回の勝者 blend は -168.4、craft は 752.5。

![blend-normal.png](generator-tournament/blend-normal.png)

![blend-hard.png](generator-tournament/blend-hard.png)

![blend-ultra.png](generator-tournament/blend-ultra.png)

![craft-normal.png](generator-tournament/craft-normal.png)

![craft-hard.png](generator-tournament/craft-hard.png)

![craft-ultra.png](generator-tournament/craft-ultra.png)

## 代表盤面

黒丸は答えのねこ。領域の色はゲームと同じ並び。

![grow-normal.png](generator-tournament/grow-normal.png)

![grow-hard.png](generator-tournament/grow-hard.png)

![blob-normal.png](generator-tournament/blob-normal.png)

![blob-hard.png](generator-tournament/blob-hard.png)

![stall-normal.png](generator-tournament/stall-normal.png)

![stall-hard.png](generator-tournament/stall-hard.png)

![stall-ultra.png](generator-tournament/stall-ultra.png)

![anneal-normal.png](generator-tournament/anneal-normal.png)

![anneal-hard.png](generator-tournament/anneal-hard.png)

![anneal-ultra.png](generator-tournament/anneal-ultra.png)

![blend-normal.png](generator-tournament/blend-normal.png)

![blend-hard.png](generator-tournament/blend-hard.png)

![blend-ultra.png](generator-tournament/blend-ultra.png)

## 採用

ラウンド3の勝者 craft で、各難易度の6問目以降を作り直した。1問目から5問目は入門のまま。盤面の大きさは、そのレベルがもともと持っていた大きさのまま。いまの唯一解を種に領域を直し、直らなければ同じ大きさで新しく作る。

超難問の11×11のうち4問（レベル 24、26、29、46）は最小領域4に届かなかったので、その盤面で届いた3にした。ほかのハードと超難問は4以上。

![pack-normal-6.png](generator-tournament/pack-normal-6.png)

![pack-hard-6.png](generator-tournament/pack-hard-6.png)

![pack-ultra-6.png](generator-tournament/pack-ultra-6.png)

## 再実行

```bash
npx tsx scripts/gen/tournament.ts
TOURNAMENT_MS=8000 npx tsx scripts/gen/tournament.ts
TOURNAMENT_ROUND=3 TOURNAMENT_MS=8000 npx tsx scripts/gen/tournament.ts
npx tsx scripts/gen/build-pack.ts
```

`TOURNAMENT_ROUND=3` は、保存済みのラウンド1と2を残して、勝者ともう一段改良した方法だけを測る。

## プレイヤー評価との照合

クリア後の GOOD / ふつう / BAD は、問題の安定ID（指紋）を鍵にしてセーブに残る。集計ファイル `src/data/feedback-summary.json` に件数が入ったら、次で指標と並べる。ファイルが空のあいだは何も出さない。

```bash
npx tsx scripts/gen/join-ratings.ts
```

照合できる指標は、仮置きの段、仮置きなしで確定するねこの数、開始時の即決、1・2マスの領域、短い直線、人間の解き手の点数。BAD が即決や小さい領域に偏るかを、後からこの表で見る。
