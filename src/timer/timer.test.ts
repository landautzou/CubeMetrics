import { initialTimer, step, view, type Effect, type TimerEvent, type TimerState } from "./timer";

/** Feed events in order; collect every effect. */
function run(events: TimerEvent[], inspection: boolean, from: TimerState = initialTimer) {
  let state = from;
  const effects: Effect[] = [];
  for (const event of events) {
    const out = step(state, event, { inspection });
    state = out.state;
    effects.push(...out.effects);
  }
  return { state, effects };
}
const down = (at: number): TimerEvent => ({ type: "down", at });
const up = (at: number): TimerEvent => ({ type: "up", at });
const tick = (at: number): TimerEvent => ({ type: "tick", at });
const escape = (at: number): TimerEvent => ({ type: "escape", at });
const otherKey = (at: number): TimerEvent => ({ type: "key", at });
const blur = (at: number): TimerEvent => ({ type: "blur", at });

describe("timer without inspection", () => {
  it("starts on release after a 0.3s hold and stops on the next press", () => {
    const { effects } = run([down(0), up(300), down(10_300)], false);
    expect(effects).toEqual([{ type: "finish", ms: 10_000, penalty: "OK" }]);
  });

  it("does not start if space is let go before 0.3s", () => {
    const { state, effects } = run([down(0), up(299), down(5_000)], false);
    expect(effects).toEqual([]);
    expect(state.phase).toBe("holding"); // the press at 5s is a fresh hold, not a stop
  });

  it("shows 'solve' instead of the running time, and a ready cue once held long enough", () => {
    expect(view(run([down(0)], false).state, 299)).toEqual({ text: null, cue: "holding" });
    expect(view(run([down(0)], false).state, 300)).toEqual({ text: null, cue: "ready" });
    expect(view(run([down(0), up(600)], false).state, 7_000)).toEqual({ text: "solve", cue: "none" });
    expect(view(initialTimer, 0)).toEqual({ text: null, cue: "none" });
  });
});

describe("timer with inspection", () => {
  const inspecting = () => run([down(0), up(100)], true).state; // inspection starts at 100

  it("counts down from 15 after one press, then shows +2 and DNF", () => {
    expect(view(inspecting(), 100).text).toBe("15");
    expect(view(inspecting(), 1_099).text).toBe("15");
    expect(view(inspecting(), 1_100).text).toBe("14");
    expect(view(inspecting(), 15_099).text).toBe("1");
    expect(view(inspecting(), 15_100).text).toBe("+2");
    expect(view(inspecting(), 17_099).text).toBe("+2");
    expect(view(inspecting(), 17_100).text).toBe("DNF");
  });

  it("dings once at 10s into inspection (5s left), even while holding", () => {
    const dings = (events: TimerEvent[]) =>
      run([down(0), up(100), ...events], true).effects.filter((e) => e.type === "ding").length;
    expect(dings([tick(5_000), tick(10_099)])).toBe(0);
    expect(dings([tick(5_000), tick(10_100), tick(10_200), tick(12_000)])).toBe(1);
    expect(dings([down(9_000), tick(10_150), tick(10_300)])).toBe(1);
  });

  it.each([
    ["inside 15s", 3_000, "OK"],
    ["between 15s and 17s", 15_200, "+2"],
    ["after 17s", 17_300, "DNF"],
  ] as const)("starts on a held release %s (pressed at %i ms) with penalty %s", (_label, downAt, penalty) => {
    const startAt = downAt + 600;
    const { effects } = run([down(0), up(100), down(downAt), up(startAt), down(startAt + 10_000)], true);
    expect(effects.filter((e) => e.type === "finish")).toEqual([{ type: "finish", ms: 10_000, penalty }]);
  });

  it("goes back to the running countdown after a hold shorter than 0.5s", () => {
    const { state } = run([down(0), up(100), down(3_000), up(3_200)], true);
    expect(view(state, 5_100).text).toBe("10");
  });

  it("shows 'solve' instead of the countdown while space is held", () => {
    const { state } = run([down(0), up(100), down(3_000)], true);
    expect(view(state, 3_200)).toEqual({ text: "solve", cue: "holding" });
    expect(view(state, 3_300)).toEqual({ text: "solve", cue: "ready" });
  });

  it("does not start inspection when the stopping press is let go", () => {
    const { state } = run([down(0), up(100), down(1_000), up(1_600), down(11_600), up(11_700)], true);
    expect(state.phase).toBe("idle");
  });
});

describe("escape and other keys", () => {
  it("cancels a hold with escape, and the space release afterwards starts nothing", () => {
    const { state, effects } = run([down(0), tick(400), escape(450), up(500)], false);
    expect(effects).toEqual([]);
    expect(state.phase).toBe("idle");
  });

  it("cancels inspection with escape, whether or not space is held", () => {
    for (const events of [[escape(5_000)], [down(4_000), escape(5_000), up(5_100)]]) {
      const { state, effects } = run([down(0), up(100), ...events], true);
      expect(effects).toEqual([]);
      expect(state.phase).toBe("idle");
    }
  });

  it("stops and records a running solve with escape or any other key", () => {
    for (const stop of [escape, otherKey]) {
      const { effects } = run([down(0), up(300), stop(10_300)], false);
      expect(effects).toEqual([{ type: "finish", ms: 10_000, penalty: "OK" }]);
    }
  });

  it("never starts anything from a key other than space", () => {
    const idle = run([otherKey(0), tick(1_000)], false);
    expect(idle.state.phase).toBe("idle");
    const inspecting = run([down(0), up(100), otherKey(2_000)], true);
    expect(inspecting.state.phase).toBe("inspecting");
  });
});

describe("losing focus", () => {
  // The page never sees space go up if focus leaves while it is held.
  it("drops a hold without starting, back to idle or to the running inspection", () => {
    expect(run([down(0), blur(400), up(500)], false).state.phase).toBe("idle");
    const inspecting = run([down(0), up(100), down(2_000), blur(2_400)], true).state;
    expect(inspecting).toMatchObject({ phase: "inspecting", inspectionAt: 100 });
    expect(run([down(0), blur(50)], true).state.phase).toBe("idle"); // arming
  });

  it("leaves a running solve alone", () => {
    const { effects } = run([down(0), up(300), blur(1_000), down(10_300)], false);
    expect(effects).toEqual([{ type: "finish", ms: 10_000, penalty: "OK" }]);
  });
});

describe("recorded times", () => {
  it("are whole milliseconds, as cstimer stores them", () => {
    const { effects } = run([down(0), up(300.4), down(10_646.0000001)], false);
    expect(effects).toEqual([{ type: "finish", ms: 10_346, penalty: "OK" }]);
  });
});
