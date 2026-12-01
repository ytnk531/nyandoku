import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog.tsx";
import { Button } from "./ui/button.tsx";

type RulesDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function RulesDialog({ open, onOpenChange }: RulesDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>ルール</DialogTitle>
        <DialogDescription>ねこの居場所を、消去法で一つに絞ります。</DialogDescription>
        <ol className="mt-4 grid gap-3 text-sm leading-6">
          <li>
            <span className="font-bold">1. 各色のエリアに、ねこはちょうど1匹。</span>
            <span className="mt-1 block text-[#8a6b60]">色が辺でつながった範囲が、1つのエリアです。</span>
          </li>
          <li>
            <span className="font-bold">2. 各行に1匹、各列にも1匹。</span>
            <span className="mt-1 block text-[#8a6b60]">同じ横列・縦列に、2匹は置けません。</span>
          </li>
          <li>
            <span className="font-bold">3. ねこ同士は、辺でも角でもふれません。</span>
            <span className="mt-1 block text-[#8a6b60]">置いたねこの周囲8マスは、すべて候補から外れます。</span>
          </li>
        </ol>
        <div className="mt-4 grid gap-2 text-sm leading-6 text-[#5c463f]">
          <p>×は「ここにはいない」というメモです。クリア判定には入りません。</p>
          <p>ヒントは次に見るマスを照らすだけで、ねこは置きません。</p>
          <p>目を閉じたねこは最初からいて、動かすことはできません。</p>
          <p>ルールに反するねこは赤く光ります。チェックで、足りないところも確認できます。</p>
        </div>
        <h2 className="mt-5 text-base font-bold">操作</h2>
        <ul className="mt-2 grid gap-1 text-sm leading-6 text-[#5c463f]">
          <li>「×を付ける」「ねこを置く」を選んで、マスをタップします。</li>
          <li>×のまま指をすべらせると、まとめてメモできます。</li>
          <li>同じ状態のマスをもう一度タップすると、消せます。</li>
          <li>戻す、チェック、やり直すが使えます。経過時間は端末に残ります。</li>
        </ul>
        <p className="mt-4 text-sm leading-6">
          すべての行・列・色エリアに1匹ずついて、だれもふれていなければクリアです。
        </p>
        <Button className="mt-5 w-full" size="touch" onClick={() => onOpenChange(false)}>
          わかった
        </Button>
      </DialogContent>
    </Dialog>
  );
}
