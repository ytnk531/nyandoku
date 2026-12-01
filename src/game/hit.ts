export function cellIndexFromPoint(board: HTMLElement, x: number, y: number): number | null {
  const target = document.elementFromPoint(x, y);
  const cell = target?.closest("[data-cell]");
  if (!(cell instanceof HTMLElement) || !board.contains(cell)) return null;
  const index = Number(cell.dataset.index);
  return Number.isInteger(index) ? index : null;
}
