import { createCubeRest, type CubeSight } from "./cube";
import { cut, SIDES, type Places, type Side, type Zone, type Zones } from "./places";
import { likeness, SEARCH, WRIST_RULES, type Patch } from "./wrists";

export type LearnStep = { step: "rest" | "lift"; round: number; rounds: number };
export type Learned = { ok: true; places: Places } | { ok: false; problems: string[] };

export const ROUNDS = 3;
export const REST_MS = 3500;
export const LIFT_MS = 2000;
const LOOK_MS = 800;
const STILL = 3;
const NO_WRIST = 0.9;

const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

function middle(patches: Patch[]): Patch {
  const { width, height, values } = patches[0]!;
  return { width, height, values: values.map((_, i) => median(patches.map((p) => p.values[i]!))) };
}

function change(a: Patch, b: Patch): number {
  return a.values.reduce((sum, v, i) => sum + Math.abs(v - b.values[i]!), 0) / a.values.length;
}

interface Seen {
  looks: Patch[];
  gone: Patch[];
  moved: boolean;
}

function problemWith(side: Side, { looks, gone, moved }: Seen): string | null {
  if (moved) return `Your ${side} wrist moved while it should rest. Keep both wrists still until it says to lift.`;
  const alike = gone.filter((patch) => looks.some((look) => likeness(patch, look) >= NO_WRIST)).length;
  if (alike > 1) return `The ${side} box looks the same without your hand. Drag it onto your ${side} wrist.`;
  const stray = looks.some(
    (look, i) => !looks.some((other, j) => i !== j && likeness(padded(look), other) >= WRIST_RULES.alike),
  );
  return stray ? `Your ${side} wrist rested in a different place each time. Rest it in the same place.` : null;
}

function padded(look: Patch): Patch {
  const zone: Zone = { x: 0, y: 0, width: look.width, height: look.height };
  return cut(look, zone, zone, SEARCH);
}

export function createLearner(zones: Zones) {
  const seen: Record<Side, Seen> = {
    left: { looks: [], gone: [], moved: false },
    right: { looks: [], gone: [], moved: false },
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
        seen[side].looks.push(middle(patches));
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
    return { ok: true, places: { zones, looks: { left: seen.left.looks, right: seen.right.looks } } };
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
