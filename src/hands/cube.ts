export interface CubeSight {
  at: number;
  cube: { x: number; y: number } | null;
  turning: number;
  plain: number | null;
}

export interface CubeRest {
  still: { y: number; since: number; downAt: number } | null;
  movedAt: number | null;
  turnedAt: number;
  solved: boolean;
  doneSince: number | null;
  y: number | null;
}

export const UNKNOWN_CUBE: CubeRest = {
  still: null,
  movedAt: null,
  turnedAt: -Infinity,
  solved: false,
  doneSince: null,
  y: null,
};

const WINDOW_MS = 185;
const STILL = 14;
const FALLING = 0.84;
const FALL_MS = 1500;
const LOOK_MS = 200;
const SOLVED = 0.75;
const DONE = 0.85;
const TURNING = 0.8;
const TURNS = 2;
const UNSEEN_MS = 500;

const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
const span = (values: readonly number[]) => Math.max(...values) - Math.min(...values);

export function createCubeRest() {
  let seen: { at: number; x: number; y: number; plain: number | null }[] = [];
  let still: CubeRest["still"] = null;
  let movedAt: number | null = null;
  let toldAt = -Infinity;
  let turns = 0;
  let turnedAt = -Infinity;
  let doneSince: number | null = null;

  const fellUntil = (since: number): number => {
    for (let k = seen.length - 1; k > 0; k--) {
      const speed = (seen[k]!.y - seen[k - 1]!.y) / (seen[k]!.at - seen[k - 1]!.at);
      if (speed > FALLING) return Math.min(since, seen[k]!.at);
    }
    return since;
  };

  const disturbed = (at: number) => {
    still = null;
    movedAt = at;
  };

  return ({ at, cube, turning, plain }: CubeSight): CubeRest => {
    if (at - toldAt > UNSEEN_MS) {
      seen = [];
      still = null;
      movedAt = null;
      turns = 0;
      doneSince = null;
    }
    toldAt = at;
    if (plain !== null) {
      turns = turning > TURNING ? turns + 1 : 0;
      if (turns >= TURNS) turnedAt = at;
    }
    const last = seen.at(-1);
    if (last ? at - last.at > UNSEEN_MS : cube === null) {
      seen = [];
      disturbed(at);
    }
    if (cube) {
      seen.push({ at, x: cube.x, y: cube.y, plain });
      while (seen[0]!.at < at - FALL_MS) seen.shift();
      const from = seen.filter((s) => s.at <= at - WINDOW_MS).length - 1;
      const window = seen.slice(Math.max(0, from));
      const xs = window.map((s) => s.x);
      const ys = window.map((s) => s.y);
      if (Math.max(span(xs), span(ys)) >= STILL) disturbed(at);
      else if (from >= 0) {
        const since = still?.since ?? window[0]!.at;
        still = { y: median(ys), since, downAt: still?.downAt ?? fellUntil(since) };
      }
    }
    const looks = seen.flatMap((s) => (s.plain === null || s.at < at - LOOK_MS ? [] : [s.plain]));
    const look = looks.length > 0 ? median(looks) : null;
    if (look !== null) doneSince = look >= DONE ? (doneSince ?? at) : null;
    return { still, movedAt, turnedAt, solved: look !== null && look >= SOLVED, doneSince, y: cube?.y ?? null };
  };
}
