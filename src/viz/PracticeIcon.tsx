import type { ReactNode } from "react";
import type { ListName } from "../training/progress";

type Shape = ListName | "timer" | "times";

const SQUARES: Partial<Record<Shape, string>> = {
  PLL: "111111111",
  OLL: "111010010",
  F2L: "000111111",
  cross: "010111010",
};

const DRAWN: Partial<Record<Shape, ReactNode>> = {
  timer: (
    <path
      fillRule="evenodd"
      d="M12 1h8v4h-8zM24.5 6.2l2.8-2.8 2.6 2.6-2.8 2.8zM16 7a12 12 0 1 0 0 24a12 12 0 0 0 0-24zM16 10.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 0 1 0-17zM14.5 13h3v7h-3z"
    />
  ),
  slowest: (
    <path
      fillRule="evenodd"
      d="M13 6a9 9 0 0 0-8.3 12.5L2 26h23c3 0 5-2 5-5v-9h1V6h-2v3h-2V6h-2v6c0 4-1.5 6-4 7a9 9 0 0 0-8-13zM13 9.5a5.5 5.5 0 1 1 0 11a5.5 5.5 0 0 1 0-11zm0 3.200a2.3 2.3 0 1 0 0 4.600a2.3 2.3 0 0 0 0-4.600z"
    />
  ),
  times: (
    <>
      <path d="M2 4h6v6H2zM2 13h6v6H2zM2 22h6v6H2z" />
      <path opacity={0.35} d="M11 4h19v6H11zM11 13h19v6H11zM11 22h19v6H11z" />
    </>
  ),
};

export function PracticeIcon({ of }: { of: Shape }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">
      {DRAWN[of] ??
        Array.from(SQUARES[of]!, (filled, i) => (
          <path
            key={i}
            d={`M${2 + (i % 3) * 10} ${2 + Math.floor(i / 3) * 10}h8v8h-8z`}
            {...(filled === "0" && { opacity: 0.25 })}
          />
        ))}
    </svg>
  );
}
