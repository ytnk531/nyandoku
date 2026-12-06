import type { IntroTechnique } from "../game/technique-intro.ts";

/**
 * The lesson for each technique: shown the first time a puzzle needs it, and kept in the
 * 手筋集 screen to read again.
 * Each lesson has a small board: the lit colors or lines are where to look,
 * and the × are what the technique rules out.
 */
export type Lesson = {
  name: string;
  title: string;
  body: string[];
  /** One letter per cell, a row per string. Same letter, same color. */
  board: string[];
  /** Letters (colors) or "r<row>" lines that the reasoning starts from. */
  lit: string[];
  /** "row,col" cells the technique turns into ×. */
  marks: string[];
  /** Where to look for it on a real board. Shown in 手筋集. */
  find: string;
};

export const LESSON_COLORS: Record<string, string> = {
  a: "#e5bb4b",
  b: "#6dbce7",
  c: "#b0d995",
  d: "#c9b4e3",
  e: "#a9bfd7",
  P: "#ec86b6",
  Q: "#4bb5b3",
  R: "#ffab6d",
};

export const LESSONS: Record<IntroTechnique, Lesson> = {
  lock: {
    name: "1列そろい",
    title: "色が1つの行にそろったら",
    body: [
      "ピンクのエリアで置けるマスが、ぜんぶ同じ行にあります。ピンクのねこはこの行のどこかに入ります。",
      "だから、この行のほかの色のマスは×です。列でも、行と色を入れ替えても同じです。",
    ],
    board: ["aaabb", "cPPPb", "ccddd"],
    lit: ["P"],
    marks: ["1,0", "1,4"],
    find: "置けるマスが少なくなった色から見て、残りが1つの行（列）にまとまっていないか確かめます。",
  },
  attack: {
    name: "色ふさぎ",
    title: "置くと色をふさぐマス",
    body: [
      "ピンクのエリアは3マスです。×のマスにねこを置くと、同じ行・列と斜めも含めたまわりで、ピンクの3マスがすべてふさがります。",
      "ピンクの居場所がなくなるので、そこには置けません。×にします。",
    ],
    board: ["aaPPb", "accPb", "ddccb"],
    lit: ["P"],
    marks: ["1,2", "0,4"],
    find: "空きが2〜4マスしか残っていない色や行を探し、その空きを全部見張れるマス（同じ行・列か、斜めも含めたとなり）がないか見ます。",
  },
  "count-2": {
    name: "2色の数え上げ",
    title: "2色が2行に収まったら",
    body: [
      "ピンクとティールのエリアは、どちらも上の2行の中にあります。この2行には、この2色のねこが1匹ずつ入ります。",
      "2行がこの2色で埋まるので、上の2行のほかの色のマスは×です。行と色を入れ替えても使えます。",
    ],
    board: ["PPQQQ", "PcQdd", "ccedd", "ceeed"],
    lit: ["P", "Q"],
    marks: ["1,1", "1,3", "1,4"],
    find: "2行（2列）の幅に収まっている色を2つ探します。細長い色が並んでいる所が目印です。",
  },
  "count-n": {
    name: "3色以上の数え上げ",
    title: "N色がN行に収まったら",
    body: [
      "ピンク・ティール・オレンジの3色は、上の3行の中にしかありません。3行に3匹なので、この3行はこの3色で埋まります。",
      "上の3行のほかの色のマスは×です。4色が4行、5色が5行でも同じです。",
    ],
    board: ["PPQQRR", "PcQRRR", "PccRee", "cceeee"],
    lit: ["P", "Q", "R"],
    marks: ["1,1", "2,1", "2,2", "2,4", "2,5"],
    find: "2色で見つからないときは、3行に収まる色を3つ、4行に4つと数を増やします。残っている色が少ない行を何本かまとめて見る、逆向きの探し方もあります。",
  },
};
