import { createLearner, LIFT_MS, REST_MS, type Learned, type LearnStep } from "./learn";
import { around, FIRST_ZONES, smallSize, packPlaces, placesFrom, type Side } from "./places";
import { createWrist, likeness, SEARCH, type Patch } from "./wrists";
import { cut } from "./places";

const AREA = around(FIRST_ZONES, smallSize(false));
const FRAME = 1000 / 30;

function desk(at: number, hands: Record<Side, "resting" | "away" | "moving">, pose = 5): Patch {
  const values = new Uint8Array(AREA.width * AREA.height);
  for (let y = 0; y < AREA.height; y++) {
    for (let x = 0; x < AREA.width; x++) {
      const now = hands[x < AREA.width / 2 ? "left" : "right"];
      const shift = now === "moving" ? at / 5 : 0;
      const hand = 60 * Math.sin((x + shift) / pose + y / 7) + 40 * Math.cos((y + shift) / (pose - 1));
      const table = 60 * Math.sin(x / 3 - y / 4) + 30 * Math.cos((x * y) / 90);
      values[y * AREA.width + x] = 128 + (now === "away" ? table : hand);
    }
  }
  return { width: AREA.width, height: AREA.height, values };
}

function teach(during: (step: LearnStep["step"], round: number, at: number) => Patch, cubeSeen = true) {
  const learner = createLearner(FIRST_ZONES);
  const steps: string[] = [];
  let now: LearnStep | Learned = { step: "rest", round: 1, rounds: 3 };
  for (let at = 0; "step" in now; at += FRAME) {
    const cube = cubeSeen ? { x: 600, y: 600 } : null;
    learner.cube({ at, cube, turning: 0, plain: 0.4 });
    now = learner.see(at, during(now.step, now.round, at), AREA);
    if ("step" in now && steps.at(-1) !== `${now.step} ${now.round}`) steps.push(`${now.step} ${now.round}`);
    if (at > 4 * (REST_MS + LIFT_MS)) throw new Error("the lesson never ended");
  }
  return { steps, learned: now };
}
const BOTH = { left: "resting", right: "resting" } as const;
const NONE = { left: "away", right: "away" } as const;

describe("learning where the wrists rest", () => {
  it("asks for three rests with a lift after each, and learns looks the timer then recognises", () => {
    const { steps, learned } = teach((step, _, at) => desk(at, step === "rest" ? BOTH : NONE));
    expect(steps).toEqual(["rest 1", "lift 1", "rest 2", "lift 2", "rest 3", "lift 3"]);
    if (!learned.ok) throw new Error(learned.problems.join());
    const { zones, looks } = placesFrom(JSON.parse(JSON.stringify(packPlaces(learned.places))))!;
    const wrist = createWrist(looks.left);
    const seen = (hands: typeof BOTH | typeof NONE) => cut(desk(0, hands), AREA, zones.left, SEARCH);
    expect(Array.from({ length: 10 }, (_, i) => wrist(i * FRAME, seen(BOTH))).at(-1)!.resting).toBe(true);
    const empty = createWrist(looks.left);
    expect(Array.from({ length: 10 }, (_, i) => empty(i * FRAME, seen(NONE))).at(-1)!.resting).toBe(false);
  });

  it.each([
    [
      "the wrist moved",
      (step: string, _: number, at: number) => desk(at, step === "rest" ? { ...BOTH, left: "moving" } : NONE),
      "Your left wrist moved while it should rest",
    ],
    [
      "the box is not on the wrist",
      (step: string, _: number, at: number) => desk(at, step === "rest" ? { left: "resting", right: "away" } : NONE),
      "The right box looks the same without your hand",
    ],
    [
      "each rest was somewhere else",
      (step: string, round: number, at: number) => desk(at, step === "rest" ? BOTH : NONE, 2 + 2 * round),
      "Your left wrist rested differently",
    ],
  ])("says what went wrong when %s", (_, during, problem) => {
    const { learned } = teach(during);
    expect(learned).toEqual({ ok: false, problems: expect.arrayContaining([expect.stringContaining(problem)]) });
  });

  it("refuses rests that drift, though each is like the one before, and says which wrist and which rest", () => {
    const first = desk(0, BOTH, 5);
    const grain = first.values.map((_, i) => 60 + ((i * i * 31 + i * 17) % 131));
    const drifted = [1, 0.5, 0].map((part) => {
      const values = first.values.map((v, i) =>
        i % AREA.width < AREA.width / 2 ? part * v + (1 - part) * grain[i]! : v,
      );
      return { ...first, values };
    });
    const box = FIRST_ZONES.left;
    const alike = (a: number, b: number) =>
      likeness(cut(drifted[a]!, AREA, box, SEARCH), cut(drifted[b]!, AREA, box, 0));
    expect(Math.min(alike(0, 1), alike(1, 2))).toBeGreaterThan(0.5);
    expect(alike(0, 2)).toBeLessThan(0.5);
    const { learned } = teach((step, round) => (step === "rest" ? drifted[round - 1]! : desk(0, NONE)));
    expect(learned).toEqual({
      ok: false,
      problems: [expect.stringMatching(/^Your left wrist rested differently the (first|third) time/)],
    });
  });

  it("accepts a box over a sleeve that still looks partly the same once the hand is gone", () => {
    const rest = desk(0, BOTH);
    const bare = desk(0, NONE);
    const partly = { ...rest, values: rest.values.map((v, i) => 0.6 * v + 0.4 * bare.values[i]!) };
    const box = FIRST_ZONES.left;
    const alike = likeness(cut(partly, AREA, box, SEARCH), cut(rest, AREA, box, 0));
    expect(alike).toBeGreaterThan(0.6);
    expect(alike).toBeLessThan(0.9);
    expect(teach((step) => (step === "rest" ? rest : partly)).learned.ok).toBe(true);
  });

  it("allows hands that come back down up to 0.3 s before the lift is over", () => {
    const early = (step: string, _: number, at: number) =>
      desk(at, step === "rest" || at % (REST_MS + LIFT_MS) > REST_MS + LIFT_MS - 300 ? BOTH : NONE);
    expect(teach(early).learned.ok).toBe(true);
  });

  it("does not finish without having seen the cube lie still", () => {
    const { learned } = teach((step, _, at) => desk(at, step === "rest" ? BOTH : NONE), false);
    expect(learned).toEqual({ ok: false, problems: [expect.stringContaining("The cube was not seen lying still")] });
  });
});

describe("saved wrist places", () => {
  it("drops anything damaged", () => {
    const look = { width: 42, height: 27, values: btoa("x") };
    const zones = FIRST_ZONES;
    for (const raw of [
      null,
      {},
      { zones, looks: { left: [], right: [] } },
      { zones, looks: { left: [look], right: [look] } },
    ])
      expect(placesFrom(raw)).toBeNull();
    expect(placesFrom({ zones: { ...zones, left: { ...zones.left, x: 300 } }, looks: {} })).toBeNull();
  });
});
