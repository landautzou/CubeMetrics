export function quarterTurns(move: string): string[] {
  const double = /^(.+)2('?)$/.exec(move);
  if (!double) return [move];
  const quarter = double[1] === "M" ? "M'" : `${double[1]}${double[2]}`;
  return [quarter, quarter];
}
