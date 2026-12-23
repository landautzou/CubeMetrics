import { initialHands, step, type HandSight, type HandState, type PadSight } from "./switch";
import { initialTimer, step as stepTimer, type Effect, type TimerEvent } from "../timer/timer";

const FRAME = 1000 / 60;

function sights(...spans: [ms: number, left: PadSight, right?: PadSight][]): HandSight[] {
  const out: HandSight[] = [];
  let from = 0;
  for (const [ms, left, right = left] of spans) {
    for (let i = Math.ceil(from / FRAME); i * FRAME < from + ms; i++) out.push({ at: i * FRAME, left, right });
    from += ms;
  }
  return out;
}

function run(seen: readonly HandSight[]): TimerEvent[] {
  let state: HandState = initialHands;
  return seen.flatMap((sight) => {
    const out = step(state, sight);
    state = out.state;
    return out.event ? [out.event] : [];
  });
}

const near = (at: number) => expect.closeTo(at, -1.4);

describe("hands on the pads", () => {
  it("sends down and up at the first frame of the touch and of the lift", () => {
    expect(run(sights([500, "clear"], [1000, "hand"], [500, "clear"]))).toEqual([
      { type: "down", at: near(500) },
      { type: "up", at: near(1500) },
    ]);
  });

  it("starts on the first hand to lift", () => {
    expect(run(sights([1000, "hand"], [500, "hand", "clear"], [500, "clear"]))).toEqual([
      { type: "down", at: 0 },
      { type: "up", at: near(1000) },
    ]);
  });

  it("needs both hands", () => {
    expect(run(sights([1000, "hand", "clear"], [1000, "clear", "hand"]))).toEqual([]);
  });

  it("ignores a hand passing over in under 100 ms", () => {
    expect(run(sights([500, "clear"], [80, "hand"], [500, "clear"]))).toEqual([]);
  });

  it("ignores one clear frame while the hands rest", () => {
    expect(run(sights([1000, "hand"], [FRAME, "clear"], [1000, "hand"]))).toEqual([{ type: "down", at: 0 }]);
  });

  it("does nothing when it is unsure, and starts a touch again after it", () => {
    expect(run(sights([1000, "unsure"]))).toEqual([]);
    expect(run(sights([80, "hand"], [40, "unsure"], [80, "hand"], [500, "clear"]))).toEqual([]);
    expect(run(sights([1000, "hand"], [1000, "unsure"]))).toEqual([{ type: "down", at: 0 }]);
  });

  it("does not count a gap in the camera's frames as a held touch or as a lift", () => {
    expect(run([0, 500].map((at) => ({ at, left: "hand", right: "hand" })))).toEqual([]);
    const seen = sights([2000, "hand"]).filter(({ at }) => at < 500 || at > 1500);
    expect(run(seen)).toEqual([{ type: "down", at: 0 }]);
  });
});

describe("hands driving the timer", () => {
  it("times a solve from the lift to the touch, and does not start again until the hands touch and hold again", () => {
    const events = run(sights([800, "hand"], [9000, "clear"], [2000, "hand"], [1000, "clear"]));
    let state = initialTimer;
    const effects: Effect[] = [];
    for (const event of events) {
      const out = stepTimer(state, event, { inspection: "off", holdMs: 300, stopKey: "any" });
      state = out.state;
      effects.push(...out.effects);
    }
    expect(effects).toEqual([{ type: "finish", ms: near(9000), penalty: "OK", inspectionMs: null }]);
    expect(state).toEqual({ phase: "idle" });
  });
});
