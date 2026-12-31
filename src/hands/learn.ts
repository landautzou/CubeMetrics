import { createCubeRest, type CubeSight } from "./cube";
import { cut, SIDES, type Places, type Side, type Zone, type Zones } from "./places";
import { createWrist, likeness, SEARCH, WRIST_RULES, type Patch } from "./wrists";

export type LearnStep = { step: "rest" | "lift"; round: number; rounds: number };
export type Learned = { ok: true; places: Places } | { ok: false; problems: string[] };

export const ROUNDS = 3;
export const REST_MS = 3500;
export const LIFT_MS = 2000;
const LOOK_MS = 800;
const STILL = 3;
const NO_WRIST = 0.9;
const TIMES = ["first", "second", "third"];

const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

function middle(patches: Patch[]): Patch {
  const { width, height, values } = patches[0]!;
  return { width, height, values: values.map((_, i) => median(patches.map((p) => p.values[i]!))) };
}

function change(a: Patch, b: Patch): number {
  return a.values.reduce((sum, v, i) => sum + Math.abs(v - b.values[i]!), 0) / a.values.length;
}

interface Rest {
  look: Patch;
  frames: { at: number; patch: Patch }[];
}

interface Seen {
  rests: Rest[];
  gone: Patch[];
  moved: boolean;
}

const alikeBy = (a: Rest, b: Rest) => Math.min(likeness(padded(a.look), b.look), likeness(padded(b.look), a.look));

function strange(rest: Rest, others: Rest[]): boolean {
  if (others.some((other) => alikeBy(rest, other) < WRIST_RULES.alike)) return true;
  const wrist = createWrist(others.map((other) => other.look));
  const resting = rest.frames.filter(({ at, patch }) => wrist(at, patch).resting);
  return resting.length <= rest.frames.length / 2;
}

function oddOne(rests: Rest[]): number | null {
  const othersOf = (rest: Rest) => rests.filter((other) => other !== rest);
  if (!rests.some((rest) => strange(rest, othersOf(rest)))) return null;
  const likes = rests.map((rest) => othersOf(rest).reduce((sum, other) => sum + alikeBy(rest, other), 0));
  return likes.indexOf(Math.min(...likes));
}

function problemWith(side: Side, { rests, gone, moved }: Seen): string | null {
  const looks = rests.map((rest) => rest.look);
  if (moved) return `Your ${side} wrist moved while it should rest. Keep both wrists still until it says to lift.`;
  const alike = gone.filter((patch) => looks.some((look) => likeness(patch, look) >= NO_WRIST)).length;
  if (alike > 1) return `The ${side} box looks the same without your hand. Drag it onto your ${side} wrist.`;
  const odd = oddOne(rests);
  if (odd === null) return null;
  return `Your ${side} wrist rested differently the ${TIMES[odd]} time. Rest it the same way every time.`;
}

function padded(look: Patch): Patch {
  const zone: Zone = { x: 0, y: 0, width: look.width, height: look.height };
  return cut(look, zone, zone, SEARCH);
}

export function createLearner(zones: Zones, upright = false) {
  const seen: Record<Side, Seen> = {
    left: { rests: [], gone: [], moved: false },
    right: { rests: [], gone: [], moved: false },
  };
  const cubeRest = createCubeRest();
  let cubeStill = false;
  let startedAt: number | null = null;
  let recent: { at: number; area: Patch }[] = [];
  let done = 0;

  const part = (at: number) => {
    const into = at - (startedAt ??= at);
    const round = Math.floor(into / (REST_MS + LIFT_MS));
    return 2 * round + (into - round * (REST_MS + LIFT_MS) < REST_MS ? 0 : 1);
  };

  const keep = (area: Zone) => {
    const last = recent.at(-1)!;
    const lately = recent.filter((r) => r.at >= last.at - LOOK_MS);
    const away = lately.find((r) => r.at >= last.at - LOOK_MS / 2)!;
    for (const side of SIDES) {
      if (done % 2 === 1) seen[side].gone.push(cut(away.area, area, zones[side], SEARCH));
      else {
        const patches = lately.map((r) => cut(r.area, area, zones[side], 0));
        const moves = patches.slice(1).map((p, i) => change(p, patches[i]!));
        const frames = lately.map((r) => ({ at: r.at, patch: cut(r.area, area, zones[side], SEARCH) }));
        seen[side].rests.push({ look: middle(patches), frames });
        if (median(moves) > STILL) seen[side].moved = true;
      }
    }
    recent = [];
  };

  const verdict = (): Learned => {
    const problems = SIDES.flatMap((side) => problemWith(side, seen[side]) ?? []);
    if (!cubeStill)
      problems.push("The cube was not seen lying still. Put it down in the picture, in front of your hands.");
    if (problems.length > 0) return { ok: false, problems };
    const looks = (side: Side) => seen[side].rests.map((rest) => rest.look);
    const kept = { left: looks("left"), right: looks("right") };
    return { ok: true, places: { zones, ...(upright ? { upright } : {}), looks: kept } };
  };

  return {
    cube: (sight: CubeSight) => {
      if (cubeRest(sight).still) cubeStill = true;
    },
    see(at: number, picture: Patch, area: Zone): LearnStep | Learned {
      const now = part(at);
      while (done < now) {
        if (recent.length > 1) keep(area);
        done++;
      }
      if (done >= 2 * ROUNDS) return verdict();
      recent.push({ at, area: picture });
      while (recent[0]!.at < at - 2 * LOOK_MS) recent.shift();
      return { step: done % 2 === 0 ? "rest" : "lift", round: Math.floor(done / 2) + 1, rounds: ROUNDS };
    },
  };
}

export type Learner = ReturnType<typeof createLearner>;
