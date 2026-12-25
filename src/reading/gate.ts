export const BATCH = 8;
const MIN_GAP_MS = 25;
const FAR_BEHIND = 2 * BATCH;

export function createFrameGate() {
  let kept = -Infinity;
  return (at: number, waiting: number, spare = false) => {
    const since = at - kept;
    const gap = spare ? MIN_GAP_MS * Math.max(1, waiting / FAR_BEHIND) : MIN_GAP_MS;
    if (since === 0 || (waiting > BATCH && since > 0 && since < gap)) return false;
    kept = at;
    return true;
  };
}
