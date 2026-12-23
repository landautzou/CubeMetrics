import { useEffect, useMemo, useState } from "react";
import type { Face } from "../cube/cube";
import { applyMoves, recentre, type Move } from "../cube/moves";

const COLORS: Record<Face, string> = {
  U: "#ffffff",
  R: "#ff0000",
  F: "#00dd00",
  D: "#ffff00",
  L: "#ffaa00",
  B: "#0000ff",
};

const PLACE: Record<Face, [number, number]> = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };
const ORDER: Face[] = ["U", "R", "F", "D", "L", "B"];

export const STEP_MS = 400;
export const HOLD_MS = 1200;

export function CubeNet({ facelets, label }: { facelets: string; label?: string }) {
  return (
    <div className="cube-net" data-testid="cube-net" role={label ? "img" : undefined} aria-label={label}>
      {ORDER.map((face, f) => {
        const [col, row] = PLACE[face];
        return (
          <div key={face} className="net-face" data-face={face} style={{ gridColumn: col + 1, gridRow: row + 1 }}>
            {facelets
              .slice(f * 9, f * 9 + 9)
              .split("")
              .map((color, i) => (
                <div key={i} className="sticker" data-color={color} style={{ background: COLORS[color as Face] }} />
              ))}
          </div>
        );
      })}
    </div>
  );
}

export function PlayNet({ start, moves, label }: { start: string; moves: readonly Move[]; label: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const done = shown >= moves.length;
    const timer = setTimeout(() => setShown(done ? 0 : shown + 1), done ? HOLD_MS : STEP_MS);
    return () => clearTimeout(timer);
  }, [shown, moves.length]);
  const facelets = useMemo(() => recentre(applyMoves(start, moves.slice(0, shown))), [start, moves, shown]);
  return <CubeNet facelets={facelets} label={label} />;
}
