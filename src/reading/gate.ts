export const BATCH = 8;
const MIN_GAP_MS = 25;

export function createFrameGate() {
  let kept = -Infinity;
  return (at: number, waiting: number) => {
    if (waiting > BATCH && at - kept < MIN_GAP_MS) return false;
    kept = at;
    return true;
  };
}
