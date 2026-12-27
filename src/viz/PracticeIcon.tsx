import type { ListName } from "../training/progress";

const SQUARES: Record<ListName, string> = {
  slowest: "001011111",
  PLL: "111111111",
  OLL: "111010010",
  F2L: "000111111",
  cross: "010111010",
};

export function PracticeIcon({ of }: { of: ListName | "timer" }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">
      {of === "timer" ? (
        <path fillRule="evenodd" d="M2 6h28v16H2zM8 10v8h16v-8zM4 24h9v4H4zM19 24h9v4h-9z" />
      ) : (
        Array.from(SQUARES[of], (filled, i) => (
          <path
            key={i}
            d={`M${2 + (i % 3) * 10} ${2 + Math.floor(i / 3) * 10}h8v8h-8z`}
            {...(filled === "0" && { opacity: 0.25 })}
          />
        ))
      )}
    </svg>
  );
}
