import { type Game, type Puzzle, U } from "./base.ts";
import { boxOf, still } from "./draw.ts";

/**
 * 遊び方: a few pages per game, the rules first and then how to touch the board. Every picture is
 * drawn by the game itself, so it looks exactly like the board it explains.
 */
export type Pic = {
  /** The board as filled in: one base-36 digit per cell (or line), "." where blank. */
  s: string;
  p?: Puzzle;
  lit?: number[];
  bad?: number[];
  /** ○ or × beside the picture. */
  ok?: boolean;
  cap?: string;
};
export type Page = { title: string; body: string; pics: Pic[] };
type Guide = { p: Puzzle; pages: Page[] };

const LATIN = "1234341221434321";
const SIX = "123456456123231564564231312645645312";
const JIGSAW = "aaabcabbccdbcddd";
const blank = (length: number) => ".".repeat(length);
const at = (length: number, cells: Record<number, string>) => Array.from({ length }, (_, cell) => cells[cell] ?? ".").join("");
/** The same page over another small board. */
const on = (p: Puzzle, page: Page): Page => ({ ...page, pics: page.pics.map((pic) => ({ ...pic, p })) });
const row = (from: number, length: number) => Array.from({ length }, (_, index) => from + index);

const NUMBER_TOUCH = (s: string, cell: number, digit: string): Page => ({
  title: "マスを選んで、数字を押す",
  body: "入れたいマスをタップして、下の数字を押します。同じ数字をもう一度押すと消えます。「メモ」にすると、候補を小さく書いておけます。",
  pics: [{ s, lit: [cell], cap: "選ぶ" }, { s: s.slice(0, cell) + digit + s.slice(cell + 1), lit: [cell], cap: `「${digit}」を押す` }],
});
const latinRule = (what = "横にも縦にも、同じ数字は1つ"): Page => ({
  title: what,
  body: "4×4の盤なら1〜4、5×5なら1〜5を使います。どの横1行にも、どの縦1列にも、同じ数字は2回入りません。",
  pics: [{ s: LATIN, lit: row(4, 4), ok: true }, { s: "1234342221434321", bad: [6, 7], ok: false }],
});
const PLACE_TOUCH = (thing: string, before: string, cell: number): Page[] => [
  {
    title: "1回タップは×",
    body: "置けないとわかったマスに付ける目じるしです。なぞると続けて付けられ、もう1回タップすると消えます。置けなくなったマスには、うすい×が自動で付きます。",
    pics: [{ s: before }, { s: before.slice(0, cell) + "0" + before.slice(cell + 1), cap: "1回タップ" }],
  },
  {
    title: `2回タップは${thing}`,
    body: `同じマスをすばやく2回タップすると、${thing}を置けます。もう一度すばやく2回タップすると、なくなります。`,
    pics: [{ s: before }, { s: before.slice(0, cell) + "1" + before.slice(cell + 1), cap: "すばやく2回" }],
  },
];
const PEN_TOUCH = (yes: string, no: string, before: string, after: string, marked: string, empty = "ぬらない"): Page => ({
  title: "ペンを選んで、なぞる",
  body: `「${yes}」のペンでタップするか、指でなぞります。「${no}」は、${empty}とわかったマスに付ける目じるしです。同じところをもう一度なぞると消えます。`,
  pics: [{ s: before }, { s: after, cap: `「${yes}」` }, { s: marked, cap: `「${no}」` }],
});
const MINE_TOUCH = (before: string, flagged: string, opened: string, both: string): Page[] => [
  { title: "タップでひらく", body: "地雷がないとわかったマスを、1回タップしてひらきます。地雷をふんでも終わりにはならず、続きから遊べます。", pics: [{ s: before }, { s: opened, cap: "1回タップ" }] },
  { title: "2回タップは旗", body: "地雷だと思うマスは、すばやく2回タップして旗を立てます。旗のマスは、タップしてもひらきません。もう一度2回タップすると外れます。", pics: [{ s: opened }, { s: both, cap: "すばやく2回" }] },
  { title: "すべらせる操作も選べる", body: "盤の下で「すべらせて操作」を選ぶと、マスを押したまま、左へすべらせてひらき、右へすべらせて旗を立てます。", pics: [{ s: opened, cap: "左でひらく" }, { s: flagged, cap: "右で旗" }] },
];

export const GUIDES: Record<string, Guide> = {
  nanpure: {
    p: { w: 6, h: 6, s: SIX },
    pages: [
      { title: "横1行に、同じ数字は1つ", body: "6×6の盤なら1〜6、9×9の盤なら1〜9を使います。どの横1行にも、数字が1つずつ入ります。", pics: [{ s: SIX, lit: row(6, 6) }] },
      { title: "縦1列にも、同じ数字は1つ", body: "どの縦1列にも、数字が1つずつ入ります。", pics: [{ s: SIX, lit: [2, 8, 14, 20, 26, 32] }] },
      { title: "太枠の中にも、同じ数字は1つ", body: "太い線で囲まれた中にも、数字が1つずつ入ります。ぜんぶうめたらクリアです。", pics: [{ s: SIX, lit: [15, 16, 17, 21, 22, 23] }] },
      NUMBER_TOUCH(`${SIX.slice(0, 10)}.${SIX.slice(11)}`, 10, "2"),
    ],
  },
  ibitsu: {
    p: { w: 4, h: 4, s: LATIN, r: JIGSAW },
    pages: [
      latinRule(),
      { title: "同じ色の中にも、同じ数字は1つ", body: "枠が四角ではなく、でこぼこの形をしています。同じ色のマスに、数字が1つずつ入ります。", pics: [{ s: LATIN, lit: [0, 1, 2, 5] }] },
      NUMBER_TOUCH("1234.41221434321", 4, "3"),
    ],
  },
  wakutashi: {
    p: { w: 6, h: 6, s: SIX, r: "aabbccddeeffaggbhhiggjhhiijkklmmnnll" },
    pages: [
      { title: "まずはナンプレ", body: "どの横1行、縦1列、太枠の中にも、1〜6が1つずつ入ります。", pics: [{ s: SIX, lit: row(0, 6) }] },
      { title: "点線の中を足すと、左上の数", body: "点線で囲まれた数字を足すと、左上の小さな数になります。点線の中でも、同じ数字は2回使えません。", pics: [{ p: { w: 3, h: 1, s: "124", r: "aab" }, s: "124", lit: [0, 1], cap: "1＋2＝3" }] },
      { title: "小さい合計がねらい目", body: "「3」の2マスは1と2だけ、「11」の2マスは5と6だけです。組み合わせの少ない点線から考えます。", pics: [{ p: { w: 2, h: 1, s: "12", r: "aa" }, s: "..", cap: "1と2" }, { p: { w: 2, h: 1, s: "56", r: "aa" }, s: "..", cap: "5と6" }] },
      NUMBER_TOUCH(`${SIX.slice(0, 10)}.${SIX.slice(11)}`, 10, "2"),
    ],
  },
  futougou: {
    p: { w: 4, h: 4, s: LATIN, c: "000000100000000000100000" },
    pages: [
      latinRule(),
      { title: "不等号は、開いているほうが大きい", body: "となりどうしに不等号があったら、開いているほうに大きい数字が入ります。", pics: [{ p: { w: 2, h: 1, s: "13", c: "1" }, s: "13", ok: true }, { p: { w: 2, h: 1, s: "13", c: "1" }, s: "31", bad: [0, 1], ok: false }] },
      NUMBER_TOUCH("1234.41221434321", 4, "3"),
    ],
  },
  biru: {
    p: { w: 4, h: 4, s: LATIN, c: "0000000000000000" },
    pages: [
      { title: "数字は、ビルの高さ", body: "どの横1行、縦1列にも、違う高さのビルを1棟ずつ建てます。4×4の盤なら、高さは1〜4です。", pics: [{ s: LATIN, lit: row(4, 4) }] },
      { title: "外の数字は、見えるビルの数", body: "左から見ると、2、3、4の3棟が見えます。1は、手前の3にかくれて見えません。", pics: [{ p: { w: 4, h: 1, s: "2314", c: "0000000010" }, s: "2314", lit: [0, 1, 3] }] },
      { title: "高いビルは、うしろをかくす", body: "同じ列を右から見ると、いちばん高い4が手前なので、1棟しか見えません。", pics: [{ p: { w: 4, h: 1, s: "2314", c: "0000000001" }, s: "2314", lit: [3] }] },
      NUMBER_TOUCH("1234.41221434321", 4, "3"),
    ],
  },
  keisan: {
    p: { w: 4, h: 4, s: LATIN, r: "aabbccddeeffgghh", b: "asmdamad" },
    pages: [
      latinRule(),
      { title: "太枠の中を計算すると、左上の数", body: "「5+」なら、足して5。「6×」なら、かけて6です。3マス以上の枠もあります。", pics: [{ p: { w: 2, h: 1, s: "23", r: "aa", b: "a" }, s: "23", cap: "2＋3＝5" }, { p: { w: 2, h: 1, s: "32", r: "aa", b: "m" }, s: "32", cap: "3×2＝6" }] },
      { title: "引き算と割り算は、大きいほうから", body: "「2−」は、大きいほうから小さいほうを引いて2。並ぶ順番は、どちらでもかまいません。", pics: [{ p: { w: 2, h: 1, s: "13", r: "aa", b: "s" }, s: "13", cap: "3−1＝2" }, { p: { w: 2, h: 1, s: "42", r: "aa", b: "d" }, s: "42", cap: "4÷2＝2" }] },
      NUMBER_TOUCH("1234.41221434321", 4, "3"),
    ],
  },
  maru: {
    p: { w: 4, h: 4, s: LATIN },
    pages: [
      latinRule(),
      { title: "白丸は、差が1", body: "白丸をはさむ2つの数字は、1だけ違います。3と4や、2と3です。", pics: [{ p: { w: 2, h: 1, s: "34" }, s: "34" }, { p: { w: 2, h: 1, s: "32" }, s: "32" }] },
      { title: "黒丸は、2倍", body: "黒丸をはさむ2つの数字は、片方がもう片方の2倍です。1と2のあいだは、いつも黒丸になります。", pics: [{ p: { w: 2, h: 1, s: "24" }, s: "24" }, { p: { w: 2, h: 1, s: "12" }, s: "12" }] },
      { title: "丸がなければ、どちらでもない", body: "丸のないところは、差が1でも2倍でもありません。これも大事なヒントです。", pics: [{ p: { w: 2, h: 1, s: "41" }, s: "41" }] },
      NUMBER_TOUCH("1234.41221434321", 4, "3"),
    ],
  },
  tashizan: {
    p: { w: 3, h: 3, s: "000031052", b: "####..#.." },
    pages: [
      { title: "黒いマスの数は、合計", body: "右上の数は、右に続く白いマスの合計。左下の数は、下に続く白いマスの合計です。", pics: [{ s: "....31.52", lit: [4, 5], cap: "横は 3＋1＝4" }, { s: "....31.52", lit: [4, 7], cap: "縦は 3＋5＝8" }] },
      { title: "続くマスに、同じ数字は入らない", body: "入れるのは1〜9です。合計が4の2マスは、2＋2にはできないので、1と3に決まります。", pics: [{ s: "....31.52", lit: [4, 5], ok: true }, { s: "....22.52", bad: [4, 5], ok: false }] },
      NUMBER_TOUCH("....3..52", 5, "1"),
    ],
  },
  otonari: {
    p: { w: 4, h: 3, s: "123234141253", r: "bbbaccaaccca" },
    pages: [
      { title: "色ごとに、1から順の数字", body: "同じ色が2マスなら1と2、3マスなら1と2と3を、1つずつ入れます。", pics: [{ s: "123234141253", lit: [0, 1, 2], cap: "3マスなら1〜3" }] },
      { title: "同じ数字は、となり合わない", body: "縦と横だけでなく、ななめのとなりにも、同じ数字は置けません。", pics: [{ p: { w: 2, h: 2, s: "1231", r: "abcd" }, s: "1231", bad: [0, 3], ok: false, cap: "ななめもだめ" }] },
      NUMBER_TOUCH("12.234141253", 2, "3"),
    ],
  },
  hibiku: {
    p: { w: 4, h: 4, s: "3421123423124121", r: "aabbaabbccdeccde" },
    pages: [
      { title: "色ごとに、1から順の数字", body: "同じ色が2マスなら1と2、4マスなら1〜4を、1つずつ入れます。", pics: [{ s: "3421123423124121", lit: [0, 1, 4, 5] }] },
      { title: "同じ数字は、その数だけ離す", body: "横か縦に同じ数字があるときは、1なら1マス以上、2なら2マス以上、3なら3マス以上、間をあけます。", pics: [{ p: { w: 4, h: 1, s: "2132", r: "abcd" }, s: "2132", lit: [1, 2], ok: true, cap: "2と2の間は2マス" }, { p: { w: 4, h: 1, s: "2123", r: "abcd" }, s: "2123", bad: [0, 2], ok: false, cap: "1マスではだめ" }] },
      { title: "ななめは気にしない", body: "ななめのとなりなら、同じ数字でもかまいません。", pics: [{ p: { w: 2, h: 2, s: "1221", r: "aabb" }, s: "1221", ok: true }] },
      NUMBER_TOUCH("3421.23423124121", 4, "1"),
    ],
  },
  abc: {
    p: { w: 4, h: 4, s: "0123312012302301", c: "0000000000000000" },
    pages: [
      { title: "横にも縦にも、A・B・Cを1つずつ", body: "どの横1行にも、どの縦1列にも、AとBとCが1つずつ入ります。あまったマスは空きです。", pics: [{ s: "0123312012302301", lit: row(4, 4) }] },
      { title: "外の文字は、最初に見える文字", body: "その方向からのぞいて、いちばん手前にある文字です。左から見るとB、右から見るとCが最初に見えます。", pics: [{ p: { w: 4, h: 1, s: "0213", c: "0000000011" }, s: "0213", lit: [1, 3] }] },
      { title: "文字を選んで、タップ", body: "下のA・B・C・×を選んでから、マスをタップします。×は空きの目じるしで、なぞると続けて付けられます。「メモ」にすると、候補を小さく書けます。", pics: [{ s: blank(16) }, { s: at(16, { 5: "1" }), cap: "Aでタップ" }, { s: at(16, { 5: "1", 8: "0", 9: "0", 10: "0" }), cap: "×でなぞる" }] },
    ],
  },
  michi: {
    p: { w: 3, h: 3, s: "123894765", g: "100000001" },
    pages: [
      { title: "1から順に、となりへ進む", body: "1の次は2、2の次は3と、縦か横のとなりのマスへ進みます。ななめには進めません。", pics: [{ s: "123894765" }] },
      { title: "ぜんぶのマスを通る", body: "はじめから入っている数字も通りながら、最後の数まで1本の道でつなげばクリアです。", pics: [{ s: "123894765", ok: true }, { s: "12.5437..", bad: [1, 5], ok: false, cap: "2から3へ進めない" }] },
      { title: "数字からなぞる", body: "置いてある数字から指を動かすと、続きの数字が順に入ります。来た道を戻ると消えます。", pics: [{ s: "1.......5" }, { s: "123..4..5", cap: "1からなぞる" }] },
      { title: "1つずつ置くこともできる", body: "下の「次に置く数字」を選んで、マスをタップします。置いた数字は、すばやく2回タップすると消えます。", pics: [{ s: "1.......5" }, { s: "1..8....5", cap: "8を選んでタップ" }] },
    ],
  },
  jirai: {
    p: { w: 4, h: 4, s: "0000010000000001", o: [] },
    pages: [
      { title: "数字は、まわりの地雷の数", body: "ひらいたマスの数字は、まわり8マスにかくれた地雷の数です。数字のないマスのまわりには、地雷がありません。", pics: [{ p: { w: 3, h: 3, s: "100000010", o: [] }, s: "1...0..1.", lit: [0, 1, 2, 3, 5, 6, 7, 8], cap: "まわりに2つ" }] },
      { title: "地雷のないマスをぜんぶひらく", body: "旗は、ぜんぶ立てなくてもクリアできます。どの盤も、運にたよらず最後まで解けます。", pics: [{ p: { w: 3, h: 3, s: "100000010", o: [] }, s: "100000010", ok: true }] },
      ...MINE_TOUCH("00000.000.......", "000001000.......", "00000.00000.....", "00000100000....."),
      { title: "数字もタップできる", body: "まわりに立てた旗の数が数字と同じなら、その数字をタップすると、残りのマスを一度にひらけます。", pics: [{ p: { w: 3, h: 3, s: "100000000", o: [] }, s: "1...0....", lit: [4] }, { p: { w: 3, h: 3, s: "100000000", o: [] }, s: "100000000", cap: "数字をタップ" }] },
    ],
  },
  usotsuki: {
    p: { w: 3, h: 3, s: "100000010", o: [], b: "010132211" },
    pages: [
      { title: "数字は、ぜんぶうそ", body: "ひらいたマスの数字は、まわり8マスの地雷の数より、1多いか1少ないかのどちらかです。", pics: [{ s: "1...0..1.", lit: [0, 1, 2, 3, 5, 6, 7, 8], cap: "「3」でも本当は2つ" }] },
      { title: "数字を読みかえる", body: "「3」なら、本当は2か4。「0」なら、本当は1です。いくつもの数字を合わせて、本当の数をつきとめます。", pics: [{ p: { w: 3, h: 3, s: "100000000", o: [], b: "000000000" }, s: "1...0....", lit: [4], cap: "「0」のまわりに1つ" }] },
      ...MINE_TOUCH("....0....", "1...0....", "....00...", "1...00..."),
    ],
  },
  mozaiku: {
    p: { w: 3, h: 3, s: "110010001", c: "000010000" },
    pages: [
      { title: "数字は、9マスのうちぬる数", body: "数字のあるマスと、そのまわり8マス。あわせて9マスのうち、いくつぬるかを表します。", pics: [{ s: "110010001", ok: true, cap: "ぬったのは4マス" }] },
      { title: "角や端は、マスが少ない", body: "角の数字は4マス、端の数字は6マスのうちの数です。角の「4」なら、4マスともぬります。", pics: [{ p: { w: 3, h: 3, s: "110110000", c: "100000000" }, s: "11.11....", ok: true }] },
      PEN_TOUCH("ぬる", "ぬらない", ".........", "...111...", "000111..."),
    ],
  },
  tento: {
    p: { w: 4, h: 4, s: "0100000001000001", b: "0010000000100000" },
    pages: [
      { title: "木1本に、テント1つ", body: "どの木にも、縦か横のとなりに、その木のテントを1つ張ります。木とテントは同じ数です。", pics: [{ p: { w: 3, h: 3, s: "000000010", b: "000010000" }, s: ".......1.", ok: true }, { p: { w: 3, h: 3, s: "000000001", b: "000010000" }, s: "........1", bad: [8], ok: false, cap: "ななめはだめ" }] },
      { title: "テントどうしは、離して張る", body: "テントは、縦・横・ななめのどのとなりにも、ほかのテントを置けません。", pics: [{ p: { w: 4, h: 2, s: "10000100", b: "01000010" }, s: "1....1..", bad: [0, 5], ok: false }] },
      { title: "外の数字は、テントの数", body: "その横1行、縦1列に張るテントの数です。数が合うと、数字がうすくなります。", pics: [{ s: ".1.......1.....1", lit: row(0, 4) }] },
      ...PLACE_TOUCH("テント", "................", 1),
    ],
  },
  hoshi: {
    p: { w: 5, h: 5, s: "0100000010100000001010000", r: "aabbbaabccddbccddeeeddeee" },
    pages: [
      { title: "横1行に、星を2つ", body: "どの横1行にも、どの縦1列にも、星が2つずつ入ります。", pics: [{ p: { w: 8, h: 1, s: "01000100", r: "aaaaaaaa" }, s: "01000100", ok: true }] },
      { title: "同じ色の中にも、星を2つ", body: "色分けされたどのエリアにも、星が2つずつ入ります。", pics: [{ p: { w: 4, h: 3, s: "100000100000", r: "aaabaaabbbbb" }, s: "1.....1.....", lit: [0, 1, 2, 4, 5, 6], ok: true }] },
      { title: "星どうしは、となり合わない", body: "にゃんどくのねこと同じです。縦・横・ななめのどのとなりにも、ほかの星を置けません。", pics: [{ p: { w: 3, h: 3, s: "000010000", r: "aaaaaaaaa" }, s: "000010000", ok: true }, { p: { w: 3, h: 3, s: "000010001", r: "aaaaaaaaa" }, s: "....1...1", bad: [4, 8], ok: false }] },
      ...PLACE_TOUCH("星", blank(9), 4).map((page) => on({ w: 3, h: 3, s: "000010000", r: "aabaabbbb" }, page)),
    ],
  },
  fune: {
    p: { w: 4, h: 4, s: "1110000000101000" },
    pages: [
      { title: "下にならぶ船を、ぜんぶ見つける", body: "船は縦か横にまっすぐです。3マスの船、2マスの船、1マスの船が、下に描いてある数だけかくれています。", pics: [{ s: "1110000000101000", ok: true }] },
      { title: "外の数字は、船のマスの数", body: "その横1行、縦1列に、船のマスがいくつあるかを表します。「0」の列は、ぜんぶ海です。", pics: [{ s: "111............." , lit: row(0, 4) }] },
      { title: "船どうしは、離れている", body: "船と船は、ななめでもとなり合いません。船のまわりは、いつも海です。", pics: [{ p: { w: 3, h: 3, s: "110001000" }, s: "11...1...", bad: [1, 5], ok: false }] },
      PEN_TOUCH("船", "海", "................", "111.............", "1110............", "船がない"),
    ],
  },
  akari: {
    p: { w: 4, h: 4, s: "0010100000010100", b: ".....#....#.....", c: "0000000000000000" },
    pages: [
      { title: "あかりは、縦と横をまっすぐ照らす", body: "あかりを置くと、壁か盤の端に当たるまで、縦と横のマスが明るくなります。白いマスを、ぜんぶ明るくします。", pics: [{ p: { w: 4, h: 3, s: "000001000000", b: "..........#.", c: "000000000000" }, s: ".....1......" }] },
      { title: "あかりどうしは、照らし合わない", body: "まっすぐ見通せるところに、あかりを2つ置けません。間に壁があれば、だいじょうぶです。", pics: [{ p: { w: 4, h: 1, s: "1001", b: "....", c: "0000" }, s: "1..1", bad: [0, 3], ok: false }, { p: { w: 4, h: 1, s: "1001", b: "..#.", c: "0000" }, s: "1..1", ok: true }] },
      { title: "壁の数字は、となりのあかりの数", body: "その壁の縦と横のとなりに、あかりがいくつあるかを表します。数字のない壁は、いくつでもかまいません。", pics: [{ p: { w: 3, h: 3, s: "010100000", b: "....#....", c: "000010000" }, s: ".1.1.....", ok: true }] },
      ...PLACE_TOUCH("あかり", blank(12), 5).map((page) => on({ w: 4, h: 3, s: "000001000000", b: "..........#.", c: "000000000000" }, page)),
    ],
  },
  jishaku: {
    p: { w: 4, h: 2, s: "12002100", r: "aabbccdd" },
    pages: [
      { title: "枠の2マスに、磁石か空き", body: "太枠の2マスには、磁石が1本入るか、何も入らないかのどちらかです。磁石は、片方が＋、もう片方が−です。", pics: [{ p: { w: 2, h: 1, s: "12", r: "aa" }, s: "12", cap: "磁石" }, { p: { w: 2, h: 1, s: "00", r: "aa" }, s: "00", cap: "空き" }] },
      { title: "＋と＋、−と−は、となり合わない", body: "縦と横のとなりに、同じ記号は置けません。ななめならかまいません。", pics: [{ p: { w: 2, h: 2, s: "1221", r: "aabb" }, s: "1221", ok: true }, { p: { w: 2, h: 2, s: "1212", r: "aabb" }, s: "1212", bad: [0, 2], ok: false }] },
      { title: "外の数字は、＋と−の数", body: "上と左の赤い数字は＋の数、下と右の青い数字は−の数です。", pics: [{ s: "12002100", lit: row(0, 4) }] },
      { title: "タップしたほうが、＋になる", body: "「磁石」を選んでタップすると、そこが＋、となりが−になります。反対側をタップすると、向きが入れかわります。空きだとわかったら「空き」でタップします。", pics: [{ p: { w: 2, h: 1, s: "12", r: "aa" }, s: "12", cap: "左をタップ" }, { p: { w: 2, h: 1, s: "12", r: "aa" }, s: "21", cap: "右をタップ" }] },
    ],
  },
  oekaki: {
    p: { w: 5, h: 5, s: "0101011111111110111000100" },
    pages: [
      { title: "数字は、続けてぬるマスの数", body: "左の数字は横1行、上の数字は縦1列の分です。「5」なら、5マスを続けてぬります。", pics: [{ s: "....." + "11111" + blank(15), lit: row(5, 5) }] },
      { title: "数字が2つなら、間をあける", body: "「1 1」は、1マスぬって、1マス以上あけて、また1マスぬります。書いてある順番どおりです。", pics: [{ s: "01010" + blank(20), lit: row(0, 5) }] },
      { title: "ぬり終わると、絵が出る", body: "横と縦の数字を見くらべて、確実にぬれるマスからぬっていきます。", pics: [{ s: "0101011111111110111000100", ok: true }] },
      PEN_TOUCH("ぬる", "ぬらない", blank(25), at(25, { 5: "1", 6: "1", 7: "1", 8: "1", 9: "1" }), at(25, { 0: "0", 2: "0", 4: "0", 5: "1", 6: "1", 7: "1", 8: "1", 9: "1" })),
    ],
  },
  shirokuro: {
    p: { w: 4, h: 4, s: "0110100101101001", g: "0100000100000000" },
    pages: [
      { title: "同じ色は、2つまで", body: "白も黒も、縦か横に3つ続けて置けません。", pics: [{ p: { w: 4, h: 1, s: "0110" }, s: "0110", ok: true }, { p: { w: 4, h: 1, s: "0110" }, s: "0111", bad: [1, 2, 3], ok: false }] },
      { title: "白と黒は、同じ数", body: "どの横1行、縦1列でも、白と黒の数が同じになります。6マスなら3つずつです。", pics: [{ s: "0110100101101001", lit: row(4, 4), ok: true }] },
      { title: "タップで黒、もう1回で白", body: "タップするたびに、黒、白、なしの順に変わります。", pics: [{ p: { w: 1, h: 1, s: "0" }, s: "1", cap: "1回" }, { p: { w: 1, h: 1, s: "0" }, s: "0", cap: "2回" }, { p: { w: 1, h: 1, s: "0" }, s: ".", cap: "3回" }] },
    ],
  },
  suisou: {
    p: { w: 4, h: 4, s: "0000100011011111", r: "aabbacbbaccbcccc" },
    pages: [
      { title: "水は、下からたまる", body: "太枠の1つ1つが水そうです。水は下からたまり、同じ水そうの中では、水面の高さがそろいます。", pics: [{ p: { w: 3, h: 3, s: "000111111", r: "aaaaaaaaa" }, s: "000111111", ok: true }, { p: { w: 3, h: 3, s: "000100111", r: "aaaaaaaaa" }, s: "000100111", bad: [3], ok: false }] },
      { title: "外の数字は、水が入るマスの数", body: "その横1行、縦1列で、水が入るマスの数です。水が入らない水そうがあってもかまいません。", pics: [{ p: { w: 4, h: 2, s: "00001100", r: "aabbaabb" }, s: "....1100", lit: row(4, 4) }] },
      { title: "なぞると、水面が動く", body: "「水」を選んで水そうをタップすると、その高さまで水が入ります。指を上下に動かすと、水面もついてきます。もう一度タップすると、そこから上の水がぬけます。", pics: [{ p: { w: 2, h: 3, s: "001111", r: "aaaaaa" }, s: "......" }, { p: { w: 2, h: 3, s: "001111", r: "aaaaaa" }, s: "..1111", cap: "まん中をタップ" }] },
    ],
  },
  futago: {
    p: { w: 5, h: 5, s: "0000011011001000010011011", r: "aabbbaacbbdccceddceedddee" },
    pages: [
      { title: "ぬるマスは、2つでひと組", body: "ぬったマスは、縦か横に2つくっついて、ひと組になります。1つだけでも、3つ以上つながってもいけません。", pics: [{ p: { w: 3, h: 2, s: "110000", r: "aaaaaa" }, s: "11....", ok: true }, { p: { w: 3, h: 2, s: "110000", r: "aaaaaa" }, s: "11.1..", bad: [0, 1, 3], ok: false }] },
      { title: "どの色にも、ぬるマスは2つ", body: "同じ色の中で、ちょうど2マスをぬります。ひと組が、2つの色にまたがってもかまいません。", pics: [{ p: { w: 4, h: 3, s: "011010011001", r: "aabcaabcabbc" }, s: ".11.....1..1", cap: "" }] },
      { title: "組どうしは、くっつかない", body: "ほかの組とは、縦と横でとなり合えません。ななめならかまいません。", pics: [{ p: { w: 4, h: 2, s: "11000011", r: "aabbaabb" }, s: "11....11", ok: true }] },
      on({ w: 3, h: 2, s: "110000", r: "aaaaaa" }, PEN_TOUCH("ぬる", "ぬらない", "......", "11....", "110...")),
    ],
  },
  kaburi: {
    p: { w: 3, h: 3, s: "100000001", b: "113231322" },
    pages: [
      { title: "かぶった数字を消す", body: "同じ横1行、縦1列に同じ数字が残らないように、余分なマスをぬりつぶします。まだかぶっている数字は、色が濃く見えます。", pics: [{ p: { w: 4, h: 1, s: "0000", b: "3123" }, s: "....", lit: [0, 3], cap: "3がかぶっている" }, { p: { w: 4, h: 1, s: "0001", b: "3123" }, s: "...1", ok: true }] },
      { title: "ぬったマスは、となり合わない", body: "ぬったマスどうしは、縦と横でくっつけません。ななめならかまいません。", pics: [{ p: { w: 2, h: 2, s: "1100", b: "1221" }, s: "11..", bad: [0, 1], ok: false }, { p: { w: 2, h: 2, s: "1001", b: "1221" }, s: "1..1", ok: true }] },
      { title: "白いマスは、ぜんぶつながる", body: "残した白いマスは、縦か横にひと続きになっていなければいけません。すみに閉じこめられたマスができたら、間違いです。", pics: [{ p: { w: 3, h: 3, s: "010100000", b: "123231312" }, s: ".1.1.....", bad: [0], ok: false, cap: "左上が孤立" }] },
      { title: "「消す」でタップ", body: "余分な数字をタップして消します。もう一度タップすると戻ります。「残す」は、消さないと決めた数字に付ける丸です。", pics: [{ p: { w: 3, h: 1, s: "100", b: "113" }, s: "1..", cap: "「消す」" }, { p: { w: 3, h: 1, s: "100", b: "113" }, s: "10.", cap: "「残す」" }] },
    ],
  },
  heya: {
    p: { w: 4, h: 4, s: "1000001000000100", r: "aabbaabbccddccdd", c: "1111" },
    pages: [
      { title: "部屋の数字は、ぬるマスの数", body: "太い線で囲まれた色ごとのまとまりが、部屋です。数字のない部屋は、いくつぬってもかまいません（0でもよい）。", pics: [{ p: { w: 4, h: 2, s: "10000100", r: "aaabaaab", c: "10" }, s: "1....1..", lit: [0, 1, 2, 4, 5, 6], ok: true }] },
      { title: "ぬったマスは、となり合わない", body: "縦と横のとなりに、続けてぬれません。部屋が違ってもいけません。ななめならかまいません。", pics: [{ p: { w: 4, h: 2, s: "01100000", r: "aabbaabb", c: "00" }, s: ".11.....", bad: [1, 2], ok: false }] },
      { title: "白いマスは、ぜんぶつながる", body: "ぬらずに残したマスは、縦か横にひと続きになります。", pics: [{ p: { w: 3, h: 3, s: "010100000", r: "aaaaaaaaa", c: "0" }, s: ".1.1.....", bad: [0], ok: false, cap: "左上が孤立" }] },
      { title: "白いマスは、2部屋まで続く", body: "白いマスが、まっすぐ3つの部屋に続いてはいけません。間のどこかをぬって止めます。", pics: [{ p: { w: 6, h: 1, s: "000000", r: "aabbcc", c: "000" }, s: "000000", bad: [0, 1, 2, 3, 4, 5], ok: false }, { p: { w: 6, h: 1, s: "001000", r: "aabbcc", c: "000" }, s: "001000", ok: true }] },
      { title: "ペンを選んで、タップ", body: "「ぬる」でタップするとぬれます。もう一度タップすると消えます。「ぬらない」は、白く残すマスの目じるしです。", pics: [{ p: { w: 4, h: 2, s: "10000100", r: "aaabaaab", c: "10" }, s: "1.......", cap: "「ぬる」" }, { p: { w: 4, h: 2, s: "10000100", r: "aaabaaab", c: "10" }, s: "10..0...", cap: "「ぬらない」" }] },
    ],
  },
  shima: {
    p: { w: 4, h: 4, s: "0111101010001111", c: "1000030000000000" },
    pages: [
      { title: "数字は、島の広さ", body: "白いマスのまとまりが島です。「3」なら、数字のマスをふくめて3マスの島を作ります。1つの島に、数字は1つだけです。", pics: [{ p: { w: 3, h: 3, s: "111001101", c: "000300000" }, s: "111001101", lit: [3, 4, 7], ok: true }] },
      { title: "島どうしは、海でへだてる", body: "違う島のマスは、縦と横でとなり合えません。ななめならかまいません。", pics: [{ p: { w: 4, h: 1, s: "0010", c: "2001" }, s: "0010", ok: true }, { p: { w: 3, h: 1, s: "000", c: "201" }, s: "000", bad: [1, 2], ok: false }] },
      { title: "海は、ぜんぶつながる", body: "ぬったマスが海です。海は縦か横にひと続きで、途中で切れてはいけません。", pics: [{ p: { w: 3, h: 3, s: "101000111", c: "010000000" }, s: "101000111", bad: [0, 2], ok: false, cap: "上の海が孤立" }] },
      { title: "海の四角いかたまりはだめ", body: "2×2の4マスが、ぜんぶ海になってはいけません。どこか1マスは島です。", pics: [{ p: { w: 3, h: 2, s: "110110", c: "001000" }, s: "110110", bad: [0, 1, 3, 4], ok: false }] },
      { title: "海をなぞってぬる", body: "「海」のペンで、タップするか指でなぞります。「島」は、白く残すマスの目じるしです。できあがった島は、緑になります。", pics: [{ p: { w: 3, h: 3, s: "111001101", c: "000300000" }, s: "111......", cap: "「海」でなぞる" }, { p: { w: 3, h: 3, s: "111001101", c: "000300000" }, s: "111.0....", cap: "「島」でタップ" }] },
    ],
  },
  wakka: {
    p: { w: 2, h: 2, s: "1110", c: "1011" },
    pages: [
      { title: "線をつないで、輪を1つ作る", body: "点と点を、縦か横の線でつなぎます。できあがりは、ひとまわりしてつながった1つの輪です。枝分かれや、途中で切れたところがあってはいけません。", pics: [{ s: "110110" + "101" + "110", ok: true }] },
      { title: "数字は、まわりの線の数", body: "数字のマスを囲む4つの辺のうち、線を引く本数です。「0」のまわりには引きません。数字のないマスは、何本でもかまいません。", pics: [{ p: { w: 1, h: 1, s: "1", c: "0" }, s: "1.11", cap: "3本" }, { p: { w: 1, h: 1, s: "1", c: "0" }, s: ".1.1", cap: "2本" }] },
      { title: "点から点へ、なぞる", body: "指で点をたどると、線が引けます。引いた線の上をなぞり直すと消えます。", pics: [{ s: blank(12) }, { s: "11.........." , cap: "上をなぞる" }, { s: "11......1...", cap: "そのまま下へ" }] },
      { title: "タップで、線か×", body: "点と点の間をタップすると、線、×、なしの順に変わります。×は、線を引かないとわかったところの目じるしです。", pics: [{ s: "1...........", cap: "1回タップ" }, { s: "0...........", cap: "2回タップ" }] },
    ],
  },
  hashi: {
    p: { w: 4, h: 4, s: "2121", o: [0, 3, 12, 15] },
    pages: [
      { title: "数字の数だけ、橋を出す", body: "丸い島から、縦か横にまっすぐ橋をかけます。「3」の島からは、あわせて3本の橋が出ます。2つの島の間には、2本までかけられます。", pics: [{ s: "2121", ok: true }] },
      { title: "橋は、交差できない", body: "ほかの橋をまたいだり、島を飛びこえたりはできません。", pics: [{ p: { w: 3, h: 3, s: "11", o: [1, 3, 5, 7] }, s: "11", ok: false }] },
      { title: "すべての島を、つなげる", body: "橋を渡って、どの島からどの島へも行けるようにします。離ればなれのグループができてはいけません。", pics: [{ p: { w: 4, h: 4, s: "2002", o: [0, 3, 12, 15] }, s: "2..2", ok: false }] },
      { title: "島から島へ、指をすべらせる", body: "すべらせるたびに、1本、2本、なしの順に変わります。島と島の間をタップしても同じです。", pics: [{ s: "1...", cap: "1回" }, { s: "2...", cap: "2回" }] },
    ],
  },
  shikaku: {
    p: { w: 4, h: 3, s: "001100112222", o: [0, 3, 9] },
    pages: [
      { title: "数字の広さの四角に切る", body: "「4」なら、4マスの四角で囲みます。2×2でも、1×4でもかまいません。", pics: [{ p: { w: 4, h: 2, s: "00110011", o: [0, 3] }, s: "0011" + "0011" }, { p: { w: 4, h: 2, s: "00001111", o: [0, 7] }, s: "00001111" }] },
      { title: "1つの四角に、数字は1つ", body: "数字のない四角や、数字が2つ入った四角は作れません。盤をすき間なく切り分けたらクリアです。", pics: [{ s: "001100112222", ok: true }] },
      { title: "角から角へ、なぞって囲む", body: "囲みたいところの角から、反対の角まで指をすべらせます。いま何マスかが、指の上に出ます。囲みをタップすると消えます。", pics: [{ s: blank(12) }, { s: "00..00......", cap: "左上からななめに" }] },
    ],
  },
};

const stateOf = (s: string) => [...s].map((char) => (char === "." ? -1 : parseInt(char, 36)));
/** Width of each picture in rem, so that a cell is the same size in all of a page's pictures. */
export function widths(game: Game, guide: Guide, pics: Pic[]): number[] {
  const boxes = pics.map((pic) => boxOf(game, pic.p ?? guide.p));
  const extra = pics.some((pic) => pic.cap) ? 1.6 : 0;
  const room = 17.4 - 0.75 * (pics.length - 1);
  const scale = Math.min(room / boxes.reduce((sum, { w }) => sum + w, 0), (10.5 - extra - (pics.some((pic) => pic.ok !== undefined) ? 2 : 0)) / Math.max(...boxes.map(({ h }) => h)), 3.4 / U);
  return boxes.map(({ w }) => w * scale);
}
export function picture(game: Game, guide: Guide, pic: Pic, wide = 8, caption = false): string {
  return `<figure style="--w:${wide.toFixed(2)}rem" class="${pic.ok === undefined ? "" : pic.ok ? "ok" : "ng"}">${still(game, pic.p ?? guide.p, stateOf(pic.s), pic.lit, pic.bad)}${pic.ok === undefined ? "" : `<span class="verdict"><svg viewBox="0 0 24 24" role="img" aria-label="${pic.ok ? "正しい例" : "だめな例"}">${pic.ok ? '<circle cx="12" cy="12" r="7.500"/>' : '<path d="M6 6l12 12M18 6L6 18"/>'}</svg></span>`}${pic.cap || caption ? `<figcaption>${pic.cap ?? "&nbsp;"}</figcaption>` : ""}</figure>`;
}

/** Opens 遊び方 over the page. Resolves nothing: the board waits underneath as it was. */
export function openGuide(host: HTMLElement, game: Game) {
  const guide = GUIDES[game.id]!;
  const box = document.createElement("dialog");
  box.className = "guide";
  box.setAttribute("aria-labelledby", "guide-title");
  box.dataset.testid = "ura-guide";
  let at = 0;
  const last = guide.pages.length - 1;
  const draw = () => {
    const page = guide.pages[at]!;
    const wide = widths(game, guide, page.pics);
    box.innerHTML = `
      <div class="guide-top"><p>${game.name}の遊び方</p><button type="button" data-do="close" data-testid="ura-guide-close" class="quiet">${at < last ? "スキップ" : "閉じる"}</button></div>
      <div class="guide-pics n${page.pics.length}">${page.pics.map((pic, index) => picture(game, guide, pic, wide[index], page.pics.some((one) => one.cap))).join("")}</div>
      <h2 id="guide-title" tabindex="-1">${page.title}</h2>
      <p class="guide-body">${page.body}</p>
      <div class="guide-steps" role="img" aria-label="${guide.pages.length}ページ中${at + 1}ページ目">${guide.pages.map((_, index) => `<i class="${index === at ? "here" : ""}"></i>`).join("")}</div>
      <div class="guide-moves"><button type="button" data-do="back"${at === 0 ? " disabled" : ""}>前へ</button><button type="button" class="main" data-do="next" data-testid="ura-guide-next">${at < last ? "次へ" : "遊ぶ"}</button></div>`;
  };
  const turn = (by: number) => {
    const to = at + by;
    if (to > last) return box.close();
    if (to < 0) return;
    at = to;
    draw();
    box.querySelector<HTMLElement>("h2")!.focus({ preventScroll: true });
  };
  box.addEventListener("click", (event) => {
    const what = (event.target as HTMLElement).closest<HTMLElement>("[data-do]")?.dataset.do;
    if (event.target === box || what === "close") box.close();
    else if (what === "next") turn(1);
    else if (what === "back") turn(-1);
  });
  box.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" && at < last) turn(1);
    if (event.key === "ArrowLeft") turn(-1);
  });
  let from = 0;
  box.addEventListener("pointerdown", (event) => {
    from = event.clientX;
  });
  box.addEventListener("pointerup", (event) => {
    const far = event.clientX - from;
    if (Math.abs(far) > 60 && !(far < 0 && at === last)) turn(far < 0 ? 1 : -1);
  });
  box.addEventListener("close", () => {
    box.remove();
    host.querySelector<HTMLElement>('[data-at="board"]')?.focus({ preventScroll: true });
  });
  draw();
  host.append(box);
  box.showModal();
}
