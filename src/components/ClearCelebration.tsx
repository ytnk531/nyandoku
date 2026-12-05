import { useMemo, type CSSProperties } from "react";
import { mulberry32 } from "../game/rng.ts";
import { REGION_PALETTE } from "../game/palette.ts";
import { PawPrint } from "./CatFace.tsx";

const GOLD = ["#F6D56B", "#E8B84A", "#FFE7A3"];

type Piece = {
  id: number;
  kind: "rect" | "dot" | "paw";
  left: number;
  delay: number;
  duration: number;
  color: string;
  drift: number;
  spin: number;
  size: number;
};

type ClearCelebrationProps = {
  elapsed: number;
  burstAt: number;
  titleAt: number;
  fancy: boolean;
  reduced: boolean;
  seed: number;
  points?: number;
  onSkip: () => void;
};

export function ClearCelebration({ elapsed, burstAt, titleAt, fancy, reduced, seed, points = 0, onSkip }: ClearCelebrationProps) {
  const pieces = useMemo(() => buildPieces(seed, fancy, reduced), [seed, fancy, reduced]);
  const burst = elapsed >= burstAt;
  const title = elapsed >= titleAt;

  return (
    <button
      type="button"
      data-testid="clear-celebration"
      aria-label="演出をスキップ"
      className="fixed inset-0 z-30 overflow-hidden bg-transparent"
      onClick={onSkip}
    >
      {burst
        ? pieces.map((piece) => (
            <span key={piece.id} className={reduced ? "confetti-still" : "confetti-piece"} style={pieceStyle(piece)}>
              {piece.kind === "paw" ? (
                <PawPrint className="h-full w-full" />
              ) : (
                <span
                  className="block h-full w-full"
                  style={{
                    borderRadius: piece.kind === "dot" ? 999 : 3,
                    background: piece.color,
                  }}
                />
              )}
            </span>
          ))
        : null}
      {title ? (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span
            data-testid="clear-title"
            className={`clear-pop rounded-[28px] bg-[#fffdf8]/92 px-8 py-4 text-5xl font-black tracking-tight text-[#3d302c] shadow-[0_16px_40px_rgba(61,48,44,0.18)] ${reduced ? "clear-still" : ""}`}
          >
            クリア！
            {points > 0 ? (
              <span data-testid="clear-points" className="mt-1 block text-center text-lg text-[#e07a5f]">
                +{points}
              </span>
            ) : null}
          </span>
        </span>
      ) : null}
    </button>
  );
}

function pieceStyle(piece: Piece): CSSProperties {
  const height = piece.kind === "paw" ? piece.size : piece.kind === "dot" ? piece.size : piece.size * 1.7;
  return {
    left: `${piece.left}%`,
    color: piece.color,
    fill: piece.color,
    width: piece.size,
    height,
    animationDelay: `${piece.delay}ms`,
    animationDuration: `${piece.duration}ms`,
    ["--drift" as string]: `${piece.drift}px`,
    ["--spin" as string]: `${piece.spin}deg`,
  };
}

function buildPieces(seed: number, fancy: boolean, reduced: boolean): Piece[] {
  const random = mulberry32(seed);
  const colors = REGION_PALETTE.map((paint) => paint.color);
  const count = reduced ? 10 : fancy ? 72 : 40;
  const paws = reduced ? 3 : fancy ? 14 : 8;
  const pieces: Piece[] = [];
  for (let index = 0; index < count; index += 1) {
    const gold = fancy && random.next() < 0.34;
    const kind: Piece["kind"] = index < paws ? "paw" : random.next() < 0.3 ? "dot" : "rect";
    pieces.push({
      id: index,
      kind,
      left: random.next() * 100,
      delay: reduced ? 0 : Math.round(random.next() * 280),
      duration: reduced ? 600 : 1100 + Math.round(random.next() * 500),
      color: gold ? GOLD[random.int(GOLD.length)]! : colors[random.int(colors.length)]!,
      drift: Math.round((random.next() - 0.5) * 140),
      spin: Math.round((random.next() - 0.5) * 520),
      size: kind === "paw" ? 22 + random.int(10) : 8 + random.int(7),
    });
  }
  return pieces;
}
