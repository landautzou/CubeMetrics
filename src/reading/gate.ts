export const BATCH = 8;
const MIN_GAP_MS = 25;
const FAR_BEHIND = 2 * BATCH;
const SOLVE_FAR_BEHIND = 6 * BATCH;
const IDLE_GAP_MS = 60;

export function createIdlePace() {
  let kept = -Infinity;
  return (at: number, everyFrame: boolean) => {
    const since = at - kept;
    if (!everyFrame && since >= 0 && since < IDLE_GAP_MS) return false;
    kept = at;
    return true;
  };
}

export function createFrameGate() {
  let kept = -Infinity;
  return (at: number, waiting: number, spare = false) => {
    const since = at - kept;
    const gap = spare ? MIN_GAP_MS * Math.max(1, waiting / FAR_BEHIND) : MIN_GAP_MS;
    if (since === 0 || (waiting > (spare ? BATCH : SOLVE_FAR_BEHIND) && since > 0 && since < gap)) return false;
    kept = at;
    return true;
  };
}
