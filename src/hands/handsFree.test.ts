import desk from "../fixtures/hands/desk.json";
import { createHandsFree, type HandsSignal } from "./handsFree";
import type { CubeSight } from "./cube";
import type { Wrist } from "./wrists";

const FRAME = 1000 / 60;
const REST_Y = 600;

type CubeNow =
  | "still"
  | "sliding"
  | "turning"
  | "held still"
  | "carried"
  | "unseen"
  | "misread"
  | "solved"
  | "solved in the air"
  | "nudged"
  | "held low"
  | "turned low"
  | "last layer low"
  | "solved low"
  | "solved low, turned"
  | "slid"
  | "unread";

function scene(cubeLateBy = 0, endsSolved = true) {
  const hands = createHandsFree(() => endsSolved);
  const said: HandsSignal[] = [];
  let left: Wrist = { resting: false, since: 0 };
  let right: Wrist = { resting: false, since: 0 };
  let at = 0;
  let frame = 0;
  let y = REST_Y;
  let late: CubeSight[] = [];
  const place = (wrist: Wrist, resting: boolean | undefined) =>
    resting === undefined || resting === wrist.resting ? wrist : { resting, since: at };
  const cubeNow = (now: CubeNow) => {
    frame++;
    const wobble = frame % 2 ? 25 : 0;
    if (now === "still" || now === "solved" || now === "unread") y = REST_Y;
    if (now === "slid") y = REST_Y + 15;
    if (now === "sliding" || now === "nudged") y = REST_Y + wobble;
    if (now === "misread") y = REST_Y - 60;
    if (now === "carried") y = 420 + 3 * (frame % 20);
    if (now === "turning") y = 380 + wobble;
    if (now === "held still" || now === "solved in the air") y = 380;
    if (now.includes("low")) y = REST_Y - 100;
    return {
      at,
      cube: now === "unseen" ? null : { x: 700, y },
      turning: now.startsWith("turn") || now.endsWith("turned") ? 0.95 : 0.1,
      plain:
        now === "unread"
          ? null
          : now === "last layer low"
            ? 0.8
            : now.startsWith("solved") || now === "nudged"
              ? 1
              : 0.4,
    };
  };
  const self = {
    said,
    hands,
    lateBy(ms: number) {
      cubeLateBy = ms;
      return self;
    },
    during(ms: number, cube: CubeNow, wrists: { left?: boolean; right?: boolean; near?: boolean } = {}) {
      left = place(left, wrists.left);
      right = place(right, wrists.right);
      left = { ...left, near: wrists.near ?? left.resting };
      right = { ...right, near: wrists.near ?? right.resting };
      for (const until = at + ms; at < until; at += FRAME) {
        said.push(...hands.see({ type: "wrists", at, left, right }));
        late.push(cubeNow(cube));
        for (const sight of late.filter((s) => s.at <= at - cubeLateBy))
          said.push(...hands.see({ type: "cube", ...sight }));
        late = late.filter((s) => s.at > at - cubeLateBy);
      }
      return self;
    },
    gap(ms: number) {
      at += ms;
      return self;
    },
    escape() {
      said.push(...hands.see({ type: "release" }));
      return self;
    },
    did: () => said.map((s) => s.did),
  };
  return self;
}

const BOTH = { left: true, right: true };
const NONE = { left: false, right: false };
const readied = () => scene().during(300, "still").during(700, "still", BOTH);

function replay({ wrists, cube }: (typeof desk)[number]): HandsSignal[] {
  const hands = createHandsFree();
  let changes = 0;
  let left: Wrist = { resting: false, since: -1e6 };
  let right = left;
  return cube.flatMap(([at, x, y, turning, plain]) => {
    while (changes < wrists.length && wrists[changes]![0]! <= at!) {
      const [, l, ls, r, rs] = wrists[changes++]!;
      left = { resting: l === 1, since: ls! };
      right = { resting: r === 1, since: rs! };
    }
    const place = x === null || y === null ? null : { x: x!, y: y! };
    return [
      ...hands.see({ type: "wrists", at: at!, left, right }),
      ...hands.see({ type: "cube", at: at!, cube: place, turning: turning!, plain: plain ?? null }),
    ];
  });
}

describe("a desk recording", () => {
  it("times a real solve within two frames of the hands seen by eye", () => {
    const { solve } = desk.find((d) => d.name === "a solve")!;
    const said = replay(desk.find((d) => d.name === "a solve")!);
    expect(said.map((s) => s.did)).toEqual(["ready", "lifted", "started", "landing", "stopped"]);
    expect(Math.abs(said[2]!.at - solve![0]!)).toBeLessThan(34);
    expect(Math.abs(said[4]!.at - solve![1]!)).toBeLessThan(34);
  });

  it.each(desk.filter((d) => d.solve === null).map((d) => [d.name, d] as const))(
    "starts nothing from %s",
    (_, clip) => {
      const did = replay(clip).map((s) => s.did);
      expect(did).toContain("ready");
      expect(did).not.toContain("started");
    },
  );
});

describe("a wrist that is no longer recognised but has not moved", () => {
  const FADED = { resting: false, since: 1_000, faded: true } as const;
  const RESTING = { resting: true, since: 300 };
  const see = (
    hands: ReturnType<typeof createHandsFree>,
    from: number,
    to: number,
    right: Wrist,
    left: Wrist = RESTING,
  ) => {
    const said: HandsSignal[] = [];
    for (let at = from; at < to; at += FRAME) {
      said.push(...hands.see({ type: "wrists", at, left, right }));
      said.push(...hands.see({ type: "cube", at, cube: { x: 700, y: REST_Y }, turning: 0.1, plain: 0.4 }));
    }
    return said.map((s) => s.did);
  };

  it("drops ready at once and is not taken for a lift", () => {
    const hands = createHandsFree();
    expect(see(hands, 0, 1_000, RESTING)).toEqual(["ready"]);
    expect(see(hands, 1_000, 1_200, FADED)).toEqual(["unready"]);
  });

  it("starts nothing when it fades just after hands that were away came back, before the cube is read", () => {
    const hands = createHandsFree();
    see(hands, 0, 1_000, RESTING);
    const wrists = (at: number, wrist: Wrist) => hands.see({ type: "wrists", at, left: wrist, right: wrist });
    expect(wrists(1_010, { resting: false, since: 1_010 })).toEqual([{ did: "lifted", at: 1_010 }]);
    expect(wrists(1_700, { resting: true, since: 1_610 })).toEqual([]);
    expect(wrists(2_300, { resting: false, since: 2_300, faded: true })).toEqual([]);
    const cube = { x: 700, y: REST_Y };
    const late = Array.from({ length: 80 }, (_, i) => 1_000 + i * FRAME);
    const said = late.flatMap((at) => hands.see({ type: "cube", at, cube, turning: 0.1, plain: 0.4 }));
    expect(said.map((s) => s.did)).toEqual(["unready"]);
  });

  it("does not count as having left after Escape", () => {
    const hands = createHandsFree();
    see(hands, 0, 1_000, RESTING);
    hands.see({ type: "release" });
    see(hands, 1_000, 1_200, FADED, FADED);
    expect(see(hands, 1_200, 3_000, { resting: true, since: 1_200 })).toEqual([]);
  });
});

describe("getting ready", () => {
  it("works when the reader is so far behind that it reads only every tenth frame", () => {
    const slow = scene().during(300, "still").during(FRAME, "still", BOTH);
    for (let i = 0; i < 6; i++) slow.gap(150).during(FRAME, "still");
    expect(slow.did()).toEqual(["ready"]);
  });

  it("takes both wrists and the cube still for half a second", () => {
    expect(scene().during(300, "still").during(480, "still", BOTH).did()).toEqual([]);
    const { said } = readied();
    expect(said).toEqual([{ did: "ready", at: expect.closeTo(800, -2) }]);
  });

  it("never comes from one wrist, from a solved cube, or from a cube that is moving, held in the air or out of view", () => {
    expect(scene().during(2_000, "still", { left: true }).did()).toEqual([]);
    for (const cube of ["solved", "sliding", "turning", "unseen"] as const)
      expect(scene().during(2_000, cube, BOTH).did()).toEqual([]);
    expect(scene().during(2_000, "held still").did()).toEqual([]);
  });

  it("starts its half second again when the cube moves or a wrist leaves", () => {
    const moved = scene().during(400, "still", BOTH).during(100, "sliding");
    expect(moved.during(400, "still").did()).toEqual([]);
    expect(moved.during(400, "still").did()).toEqual(["ready"]);
    const left = scene().during(400, "still", BOTH).during(50, "still", { left: false }).during(400, "still", BOTH);
    expect(left.did()).toEqual([]);
    expect(left.during(200, "still").did()).toEqual(["ready"]);
  });

  it("still counts a half second that the slower cube reader only confirms after the lift", () => {
    const hands = createHandsFree();
    const at = (ms: number) => ({ type: "cube", at: ms, cube: { x: 700, y: REST_Y }, turning: 0, plain: 0.4 }) as const;
    const rest: Wrist = { resting: true, since: 0 };
    const away: Wrist = { resting: false, since: 600 };
    hands.see({ type: "wrists", at: 100, left: rest, right: rest });
    hands.see({ type: "wrists", at: 620, left: away, right: away });
    expect(hands.needsCube()).toBe(true);
    const said = Array.from({ length: 40 }, (_, i) => hands.see(at(i * FRAME))).flat();
    expect(said).toEqual([
      { did: "ready", at: 500 },
      { did: "lifted", at: 600 },
    ]);
  });
});

describe("losing ready", () => {
  it("happens within a third of a second when the cube moves under still wrists, and no clock follows", () => {
    expect(readied().during(300, "sliding").did()).toEqual(["ready", "unready"]);
    expect(readied().during(300, "sliding").during(3_000, "turning", NONE).did()).toEqual(["ready", "unready"]);
  });

  it("happens when the cube is out of view for longer than half a second, but not for a shorter flicker", () => {
    expect(readied().during(400, "unseen").during(300, "still").did()).toEqual(["ready"]);
    expect(readied().during(600, "unseen").did()).toEqual(["ready", "unready"]);
  });

  it("does not come from the camera skipping, or from one frame that puts the cube elsewhere", () => {
    expect(readied().gap(300).during(500, "still").did()).toEqual(["ready"]);
    expect(readied().during(FRAME, "misread").during(500, "still").did()).toEqual(["ready"]);
    const started = readied().gap(300).during(200, "still").during(300, "still", NONE).during(500, "turning");
    expect(started.did()).toEqual(["ready", "lifted", "started"]);
  });

  it.each([0, 300])("does not come from a wrist that twitches and rests again, with the cube %i ms late", (late) => {
    const twitched = scene(late).during(300, "still").during(1_200, "still", BOTH);
    twitched.during(150, "still", { right: false }).during(late + 100, "still", BOTH);
    expect(twitched.did()).toEqual(["ready", "lifted", "returned"]);
    twitched
      .during(500, "still")
      .during(300, "still", NONE)
      .during(late + 500, "turning");
    expect(twitched.did()).toEqual(["ready", "lifted", "returned", "lifted", "started"]);
    expect(twitched.said.at(-1)!.at).toBeCloseTo(1_750 + late + 500, -2);
  });

  it("does come from hands that were away for longer, and takes the half second again", () => {
    const back = readied().during(700, "still", NONE).during(300, "still", BOTH);
    expect(back.did()).toEqual(["ready", "lifted", "unready"]);
    expect(back.during(400, "still").did().at(-1)).toBe("ready");
  });

  it("happens when the cube's pictures stop coming", () => {
    const { hands } = readied();
    const rest: Wrist = { resting: true, since: 300 };
    expect(hands.see({ type: "wrists", at: 3_000, left: rest, right: rest })).toEqual([]);
    expect(hands.see({ type: "wrists", at: 5_500, left: rest, right: rest })).toEqual([{ did: "unready", at: 5_500 }]);
  });

  it("by Escape lasts until the wrists have left and come back", () => {
    const undone = readied().escape().during(3_000, "still");
    expect(undone.did()).toEqual(["ready"]);
    expect(undone.during(200, "still", { left: false }).during(1_000, "still", BOTH).did()).toEqual(["ready"]);
    expect(undone.during(200, "still", NONE).during(1_000, "still", BOTH).did()).toEqual(["ready", "ready"]);
  });
});

describe("starting", () => {
  it.each([0, 300])("is not lost to a look at the cube before the first turn, with the cube %i ms late", (late) => {
    const { said, did } = scene(late)
      .during(300, "still")
      .during(1_200, "still", BOTH)
      .during(300, "still", NONE)
      .during(100, "carried")
      .during(700, "held still")
      .during(late + 500, "turning");
    expect(did()).toEqual(["ready", "lifted", "started"]);
    expect(said.at(-1)!.at).toBeCloseTo(1_500, -2);
  });

  it("is not lost when both wrists seem to rest for a moment after the pick-up", () => {
    const run = readied().during(300, "still", NONE).during(100, "carried").during(300, "turning", BOTH);
    expect(run.during(500, "turning", NONE).did()).toEqual(["ready", "lifted", "started"]);
  });

  it.each([130, 600])(
    "is not lost when hands held still in the air pass for resting, %i ms before the cube is read",
    (late) => {
      const run = scene(late).during(300, "still").during(1_200, "still", BOTH).during(200, "still", NONE);
      run
        .during(180, "held still")
        .during(250, "held still", BOTH)
        .during(late + 700, "turning", NONE);
      expect(run.did()).toEqual(["ready", "lifted", "started"]);
      expect(run.said.at(-1)!.at).toBeCloseTo(1_500, -2);
    },
  );

  it("is not lost when the hands hide the cube while they pass for resting", () => {
    const run = readied().during(200, "still", NONE).during(200, "unseen", BOTH).during(600, "turning", NONE);
    expect(run.did()).toEqual(["ready", "lifted", "started"]);
  });

  it("counts from the last lift when a twitch came just before it and the cube is read late", () => {
    const run = scene(600).during(300, "still").during(1_200, "still", BOTH).during(100, "still", NONE);
    run.during(250, "still", BOTH).during(300, "still", NONE).during(1_600, "turning");
    expect(run.did()).toEqual(["ready", "lifted", "started"]);
    expect(run.said.at(-1)!.at).toBeCloseTo(1_850, -2);
  });

  it("does not come from a scrambled cube put down again before it was turned", () => {
    const put = readied().during(300, "still", NONE).during(700, "held still").during(400, "still", BOTH);
    expect(put.did()).toEqual(["ready", "lifted", "unready"]);
  });

  it("waits for the lift, the pick-up and the first turns, then counts from the lift", () => {
    const { said, during } = readied().during(300, "still", NONE);
    during(100, "carried");
    expect(said.map((s) => s.did)).toEqual(["ready", "lifted"]);
    during(400, "turning");
    expect(said.at(-1)).toEqual({ did: "started", at: said.at(-2)!.at });
  });

  it("is not lost to a wrist that came back near its place after the turns, when the cube is read late", () => {
    const run = scene(300).during(300, "still").during(1_100, "still", BOTH).during(300, "still", NONE);
    run.during(100, "carried").during(250, "turning").during(500, "turning", { left: true });
    expect(run.did()).toEqual(["ready", "lifted", "started"]);
  });

  it.each([1_300, 2_000])("is not lost when the cube is read %i ms late", (late) => {
    const { said, did } = scene(late)
      .during(300, "still")
      .during(1_500, "still", BOTH)
      .during(300, "still", NONE)
      .during(late + 3_000, "turning");
    expect(did()).toEqual(["ready", "lifted", "started"]);
    expect(said.at(-1)!.at).toBeCloseTo(1_800, -2);
  });

  it("comes from nothing else: one wrist, a lift without the cube, or a cube moved and put down", () => {
    const one = readied().during(300, "still", { left: false }).during(3_000, "turning");
    expect(one.did()).not.toContain("started");
    const cubeStays = readied().during(1_500, "still", NONE);
    expect(cubeStays.did()).toEqual(["ready", "lifted", "unready"]);
    const moved = readied().during(300, "still", NONE).during(900, "carried").during(400, "still");
    expect(moved.did()).toEqual(["ready", "lifted", "unready"]);
  });
});

describe("stopping", () => {
  const solving = () => readied().during(300, "still", NONE).during(5_000, "turning");
  const hint = (near: boolean) => ({ resting: false, since: 1_000, near });

  it("holds the clock within a tenth of a second of the wrists landing, long before the stop is sure", () => {
    const { hands } = solving();
    const said: HandsSignal[] = [];
    for (let at = 6_400; at < 6_600; at += FRAME)
      said.push(...hands.see({ type: "wrists", at, left: hint(true), right: hint(true) }));
    expect(said).toEqual([{ did: "landing", at: expect.closeTo(6_440, -2) }]);
  });

  it("lets the clock run on when the wrists leave again, and after a second when the cube never came down", () => {
    const run = solving();
    const then = (ms: number, near: boolean) => {
      const before = run.said.length;
      return run.during(ms, "turning", { near }).did().slice(before);
    };
    expect(then(200, true)).toEqual(["landing"]);
    expect(then(200, false)).toEqual(["resumed"]);
    expect(then(3_000, true)).toEqual(["landing", "resumed"]);
    expect(then(200, false)).toEqual([]);
    expect(then(200, true)).toEqual(["landing"]);
  });

  it.each([1_200, 2_000])(
    "keeps the clock held while the cube is read %i ms late, then stops at the landing",
    (late) => {
      const { said, did } = solving()
        .lateBy(late)
        .during(100, "solved")
        .during(late + 600, "solved", BOTH);
      expect(did()).toEqual(["ready", "lifted", "started", "landing", "stopped"]);
      expect(said.at(-1)).toEqual({ did: "stopped", at: expect.closeTo(6_400, -2), from: "wrists" });
    },
  );

  it("lets the clock run on when the wrists rest but the cube is not read at all", () => {
    const run = solving();
    const said: HandsSignal[] = [];
    for (let at = 6_400; at < 12_000; at += FRAME)
      said.push(...run.hands.see({ type: "wrists", at, left: hint(true), right: hint(true) }));
    expect(said).toEqual([
      { did: "landing", at: expect.closeTo(6_440, -2) },
      { did: "resumed", at: expect.closeTo(10_440, -2) },
    ]);
  });

  it("asks for the cube to be looked at ahead only while the clock is held", () => {
    const run = solving();
    expect(run.hands.landing()).toBe(false);
    run.during(200, "turning", { near: true });
    expect(run.hands.landing()).toBe(true);
    run.during(200, "turning", { near: false });
    expect(run.hands.landing()).toBe(false);
    run.during(1_500, "still", BOTH);
    expect(run.did().at(-1)).toBe("stopped");
    expect(run.hands.landing()).toBe(false);
  });

  it("does not take wrists near their places for a landing in the first three seconds, but still stops on a real one", () => {
    const started = () => readied().during(300, "still", NONE).during(1_000, "turning");
    const { hands } = started();
    const said: HandsSignal[] = [];
    for (let at = 2_400; at < 4_500; at += FRAME)
      said.push(...hands.see({ type: "wrists", at, left: hint(true), right: hint(true) }));
    expect(said).toEqual([{ did: "landing", at: expect.closeTo(4_000, -2) }]);
    expect(started().during(500, "solved", BOTH).did()).toEqual(["ready", "lifted", "started", "stopped"]);
  });

  it("runs on through wrists that pause in a solve without looking as they did at rest", () => {
    expect(
      solving()
        .during(150, "turning", { ...BOTH, near: false })
        .during(500, "turning", NONE)
        .did()
        .at(-1),
    ).toBe("started");
  });

  it("holds the clock for one wrist or none only once the cube is down", () => {
    const { hands } = solving();
    for (let at = 6_400; at < 7_000; at += FRAME)
      expect(hands.see({ type: "wrists", at, left: hint(true), right: hint(false) })).toEqual([]);
    const { said } = solving().during(400, "solved");
    expect(said.at(-1)).toEqual({ did: "landing", at: expect.closeTo(6_300 + 64, -2) });
  });

  it("is when both wrists touch, once the cube is down", () => {
    const { said } = solving().during(60, "solved").during(500, "solved", BOTH);
    expect(said.at(-1)).toEqual({ did: "stopped", at: expect.closeTo(6_360, -2), from: "wrists" });
  });

  it("is worked out from the cube when the wrists are not seen landing", () => {
    const { said } = solving().during(1_200, "solved");
    expect(said.at(-1)).toEqual({ did: "stopped", at: expect.closeTo(6_300 + 64, -2), from: "cube" });
  });

  describe("when the cube is picked up again at once", () => {
    const LATE = 250;
    const late = () =>
      scene(LATE).during(300, "still").during(1_000, "still", BOTH).during(300, "still", NONE).during(5_000, "turning");
    const LANDED = 6_600;
    const stops = (said: HandsSignal[]) => said.filter((s) => s.did === "stopped" || s.did === "resumed");

    it.each([150, 250, 400])("still stops at the landing, with the hands down for only %i ms", (ms) => {
      for (const near of [true, false]) {
        const { said } = late()
          .during(ms, "solved", { ...BOTH, near })
          .during(2_000, "turning", NONE);
        expect(stops(said)).toEqual([{ did: "stopped", at: expect.closeTo(LANDED, -2), from: "wrists" }]);
      }
    });

    it("stops when the hands touched too briefly to be seen resting", () => {
      const { said } = late().during(120, "solved", { near: true }).during(2_000, "turning");
      expect(stops(said)).toEqual([{ did: "stopped", at: expect.closeTo(LANDED + 80, -2), from: "cube" }]);
    });

    it("runs on when the hands were not seen at all, because the last layer can look solved too", () => {
      const { said } = late().during(400, "solved").during(2_000, "turning");
      expect(stops(said).map((s) => s.did)).toEqual(["resumed"]);
    });

    it("counts from when the cube came down, not from a nudge on the desk", () => {
      const { said } = late()
        .during(150, "solved", { near: true })
        .during(100, "nudged", { near: false })
        .during(300, "solved")
        .during(2_000, "turning");
      expect(stops(said)).toEqual([{ did: "stopped", at: expect.closeTo(LANDED + 80, -2), from: "cube" }]);
    });

    it("runs on when the cube was put down unsolved without the hands landing", () => {
      const { did } = late().during(400, "still").during(2_000, "turning");
      expect(did()).toEqual(["ready", "lifted", "started"]);
    });

    it("runs on when the hands came near with a solved-looking cube still in the air", () => {
      const { said } = late().during(300, "solved in the air", { near: true }).during(2_000, "turning");
      expect(stops(said).map((s) => s.did)).toEqual(["resumed"]);
    });
  });

  describe("with the cube held low in the middle of a solve", () => {
    const STARTED = ["ready", "lifted", "started"];

    it("does not come from a look at an unsolved cube, nor pause the clock", () => {
      for (const cube of ["held low", "last layer low"] as const)
        expect(solving().during(2_500, cube).during(1_000, "turning").did()).toEqual(STARTED);
    });

    it("does not come sooner because the cube was lowered quickly a second before", () => {
      const run = solving().during(1_000, "turned low").during(600, "held low").during(1_000, "turning");
      expect(run.did()).toEqual(STARTED);
    });

    it("does not come while the cube is being turned, however solved it looks", () => {
      expect(solving().during(4_000, "solved low, turned").did()).not.toContain("stopped");
      expect(solving().during(5_000, "turned low").did()).toEqual(STARTED);
    });

    it("does not come from a cube that looks solved only for a moment", () => {
      const run = solving().during(1_500, "last layer low").during(250, "solved low").during(500, "last layer low");
      expect(run.did()).not.toContain("stopped");
    });

    it("forgets wrists that seemed to rest, and a solved look, once the cube is turned", () => {
      const run = solving().during(300, "held low").during(100, "held low", BOTH).during(2_000, "turned low", NONE);
      run.during(900, "held low").during(500, "solved low").during(500, "turned low").during(200, "held low", BOTH);
      expect(run.did()).not.toContain("stopped");
    });

    it("counts to the last turn when the cube was finished low and the hands are not seen", () => {
      const { said } = solving().during(2_000, "turned low").during(1_500, "solved low");
      expect(said.at(-1)).toEqual({ did: "stopped", at: expect.closeTo(8_300 + 64, -2), from: "cube" });
    });

    it("does not come from both wrists seeming to rest for a moment", () => {
      const run = solving().during(100, "held low").during(500, "held low", BOTH).during(1_000, "turning", NONE);
      expect(run.did()).not.toContain("stopped");
    });
  });

  describe("on a cube that is not solved", () => {
    it("needs no wait in practice of a step that does not end solved, even if the cube is picked up at once", () => {
      const run = scene(0, false).during(300, "still").during(700, "still", BOTH).during(300, "still", NONE);
      const { said } = run.during(5_000, "turning").during(400, "still", BOTH).during(500, "turning", NONE);
      expect(said.at(-1)).toEqual({ did: "stopped", at: expect.closeTo(6_300, -2), from: "wrists" });
    });

    it("is at the landing of both hands, once nothing was turned for a moment", () => {
      const { said } = solving().during(60, "still").during(1_000, "still", BOTH);
      expect(said.at(-1)).toEqual({ did: "stopped", at: expect.closeTo(6_360, -2), from: "wrists" });
    });

    it("stops a practice step within about a second when the hands are not seen", () => {
      const run = scene(0, false).during(300, "still").during(700, "still", BOTH).during(300, "still", NONE);
      const { said } = run.during(5_000, "turning").during(1_300, "still");
      expect(said.at(-1)).toEqual({ did: "stopped", at: expect.closeTo(6_300 + 64, -2), from: "cube" });
    });

    it("counts from when it came down, not from a short nudge two seconds later", () => {
      const { said } = solving().during(2_000, "still").during(50, "slid").during(3_500, "still");
      expect(said.at(-1)).toEqual({ did: "stopped", at: expect.closeTo(6_300 + 64, -2), from: "cube" });
    });

    it("stops although the stickers cannot be read after the last turn", () => {
      const run = solving().during(1_500, "unread", BOTH);
      expect(run.said.at(-1)).toEqual({ did: "stopped", at: expect.closeTo(6_300, -2), from: "wrists" });
    });

    it("takes three seconds on the desk when the hands are not seen", () => {
      const run = solving().during(2_900, "still");
      expect(run.did()).not.toContain("stopped");
      run.during(500, "still");
      expect(run.said.at(-1)).toEqual({ did: "stopped", at: expect.closeTo(6_300 + 64, -2), from: "cube" });
    });
  });

  it("does not come from a pause with the cube in the air, and a stop needs the wrists to leave before the next ready", () => {
    const paused = solving().during(3_000, "held still").during(500, "turning");
    expect(paused.did()).toEqual(["ready", "lifted", "started"]);
    paused.during(3_000, "still", BOTH);
    expect(paused.did()).toEqual(["ready", "lifted", "started", "landing", "stopped"]);
    expect(paused.during(200, "still", NONE).during(700, "still", BOTH).did().at(-1)).toBe("ready");
  });
});

it("is not ready while the cube is inspected in the air, and is again once it is back and both wrists rest", () => {
  const inspecting = readied().during(300, "still", NONE).during(500, "carried").during(400, "turning").escape();
  const before = inspecting.said.length;
  inspecting.during(2_000, "held still").during(1_000, "carried").during(1_000, "still");
  expect(inspecting.said).toHaveLength(before);
  expect(inspecting.during(700, "still", BOTH).did().slice(before)).toEqual(["ready"]);
});

it("asks for the cube only from the moment both wrists rest", () => {
  const idle = scene().during(1_000, "still", { left: true });
  expect(idle.hands.needsCube()).toBe(false);
  expect(idle.during(20, "still", BOTH).hands.needsCube()).toBe(true);
});
