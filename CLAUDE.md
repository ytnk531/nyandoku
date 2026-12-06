# にゃんどく

スマホ向けのねこロジックパズル（React + Vite + Tailwind）。説明は README.md。

## 確認

- `npm run lint` / `npm test` / `npm run check` / `npm run test:e2e` が CI と同じ。
- 画面の見た目に関わる変更をしたら、コミット前に `visual-check` スキル（`.claude/skills/visual-check/SKILL.md`）の手順で、複数サイズの重なりチェックとスクリーンショット確認を必ずやる。PC 幅での位置ずれが繰り返し起きている。
- e2e と check はスクリーンショット（`docs/screenshots/`、`docs/scores-*.png`）を書き換えるので、意図しない差分はコミット前に戻す。
