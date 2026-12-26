export interface Patch {
  width: number;
  height: number;
  values: Uint8Array;
}

export interface Wrist {
  resting: boolean;
  since: number;
  faded?: true;
  near?: boolean;
}

export interface WristRules {
  alike: number;
  calm: number;
  moving: number;
  settled: number;
  contrast: number;
}

export const WRIST_RULES: WristRules = { alike: 0.5, calm: 2.5, moving: 4.5, settled: 44, contrast: 58 };

export const SEARCH = 10;
const SEARCH_STEP = 2;
const SETTLE_MS = 80;
const LOOK_AGAIN_MS = 100;
const STAYS_ALIKE = 0.8;
const POOR_LOOKS = 3;
const BLIND_MS = 500;
const LANDING_MS = 1000;
const NEAR = 0.75;
const DULLEST = 0.25;
const PROPER_REST_MS = 400;

function difference(a: Patch, b: Patch): number {
  let sum = 0;
  for (let y = SEARCH; y < a.height - SEARCH; y++)
    for (let i = y * a.width + SEARCH; i < (y + 1) * a.width - SEARCH; i++)
      sum += Math.abs(a.values[i]! - b.values[i]!);
  return sum / ((a.width - 2 * SEARCH) * (a.height - 2 * SEARCH));
}

function smoothed({ width, height, values }: Patch): Patch {
  const out = new Uint8Array(values.length);
  for (let y = 0; y < height; y++) {
    const above = Math.max(0, y - 1) * width;
    const row = y * width;
    const below = Math.min(height - 1, y + 1) * width;
    for (let x = 0; x < width; x++) {
      const before = Math.max(0, x - 1);
      const after = Math.min(width - 1, x + 1);
      let sum = 0;
      for (const line of [above, row, below]) sum += values[line + before]! + values[line + x]! + values[line + after]!;
      out[row + x] = Math.round(sum / 9);
    }
  }
  return { width, height, values: out };
}

function contrast({ width, height, values }: Patch): number {
  let sum = 0;
  let squares = 0;
  for (let y = SEARCH; y < height - SEARCH; y++)
    for (let i = y * width + SEARCH; i < (y + 1) * width - SEARCH; i++) {
      sum += values[i]!;
      squares += values[i]! ** 2;
    }
  const n = (width - 2 * SEARCH) * (height - 2 * SEARCH);
  return Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2));
}

export function likeness(patch: Patch, look: Patch): number {
  const { width, height, values } = look;
  const n = width * height;
  let mean = 0;
  for (const v of values) mean += v;
  mean /= n;
  const centred = Float32Array.from(values, (v) => v - mean);
  let own = 0;
  for (const v of centred) own += v * v;
  let best = -1;
  for (let dy = 0; dy <= patch.height - height; dy += SEARCH_STEP) {
    for (let dx = 0; dx <= patch.width - width; dx += SEARCH_STEP) {
      let sum = 0;
      let squares = 0;
      let both = 0;
      for (let y = 0, k = 0; y < height; y++) {
        const row = (dy + y) * patch.width + dx;
        for (let x = 0; x < width; x++, k++) {
          const v = patch.values[row + x]!;
          sum += v;
          squares += v * v;
          both += v * centred[k]!;
        }
      }
      best = Math.max(best, both / Math.sqrt(Math.max(1e-6, own * (squares - (sum * sum) / n))));
    }
  }
  return best;
}

export function createWrist(looks: readonly Patch[], rules: WristRules = WRIST_RULES) {
  let wrist: Wrist = { resting: false, since: 0 };
  let recent: { at: number; smooth: Patch }[] = [];
  let dullness = 1;
  let calmSince: number | null = null;
  let movedAt: number | null = null;
  let lookedAt = -Infinity;
  let alike = false;
  let poorLooks = 0;
  let bestLike = 0;
  let restLike = 1;

  const forgetLook = () => {
    alike = false;
    poorLooks = 0;
    lookedAt = -Infinity;
  };

  const likeLooks = (patch: Patch) => Math.max(...looks.map((look) => likeness(patch, look)));

  const landedAt = (smooth: Patch): number => {
    let k = recent.length - 1;
    while (k > 0 && difference(recent[k - 1]!.smooth, smooth) <= rules.settled * dullness) k--;
    return recent[k]!.at;
  };

  const see = (at: number, patch: Patch, landing: boolean): Wrist => {
    const last = recent.at(-1);
    const blind = last !== undefined && at - last.at > BLIND_MS;
    if (blind) recent = [];
    const smooth = smoothed(patch);
    const moved = last === undefined || blind ? Infinity : difference(smooth, last.smooth);
    recent.push({ at, smooth });
    while (recent[0]!.at < at - LANDING_MS) recent.shift();

    calmSince = moved < rules.calm ? (calmSince ?? at) : null;
    const settled = calmSince !== null && at - calmSince >= SETTLE_MS;
    if ((wrist.resting || settled) && (blind || at - lookedAt >= LOOK_AGAIN_MS)) {
      const like = likeLooks(patch);
      alike = like >= rules.alike * (wrist.resting ? STAYS_ALIKE : 1);
      poorLooks = alike ? 0 : poorLooks + 1;
      bestLike = wrist.resting ? Math.max(bestLike, like) : like;
      if (wrist.resting && !landing && at - wrist.since >= PROPER_REST_MS) restLike = bestLike;
      lookedAt = at;
    }
    if (!wrist.resting) {
      if (settled && alike) {
        dullness = Math.min(1, Math.max(DULLEST, contrast(smooth) / rules.contrast));
        wrist = { resting: true, since: landedAt(smooth) };
        movedAt = null;
      } else if (!settled) forgetLook();
      if (wrist.faded && moved >= rules.moving) wrist = { resting: false, since: at };
      return wrist;
    }
    const poor = !alike && (calmSince === null || poorLooks >= POOR_LOOKS);
    if (!alike && (blind || (poor && calmSince !== null))) wrist = { resting: false, since: at, faded: true };
    else if (poor) wrist = { resting: false, since: movedAt ?? at };
    else if (moved < rules.moving * dullness) movedAt = null;
    else if (movedAt === null) movedAt = at;
    else wrist = { resting: false, since: movedAt };
    if (!wrist.resting) {
      calmSince = null;
      forgetLook();
    }
    return wrist;
  };

  return (at: number, patch: Patch, landing = false): Wrist => {
    const now = see(at, patch, landing);
    if (!landing) return now;
    return { ...now, near: likeLooks(patch) >= NEAR * restLike };
  };
}
