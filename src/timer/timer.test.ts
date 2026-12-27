import { initialTimer, step, view, type Effect, type TimerEvent, type TimerOptions, type TimerState } from "./timer";
import { DEFAULT_FORMAT } from "../stats/format";

const DEFAULT_OPTIONS: TimerOptions = { inspection: "off", holdMs: 300, stopKey: "any" };

function run(events: TimerEvent[], options: boolean | Partial<TimerOptions>, from: TimerState = initialTimer) {
  const opts: TimerOptions =
    typeof options === "boolean"
      ? { ...DEFAULT_OPTIONS, inspection: options ? "up" : "off" }
      : { ...DEFAULT_OPTIONS, ...options };
  let state = from;
  const effects: Effect[] = [];
  for (const event of events) {
    const out = step(state, event, opts);
    state = out.state;
    effects.push(...out.effects);
  }
  return { state, effects };
}
const down = (at: number): TimerEvent => ({ type: "down", at });
const up = (at: number): TimerEvent => ({ type: "up", at });
const tick = (at: number): TimerEvent => ({ type: "tick", at });
const escape = (at: number): TimerEvent => ({ type: "escape", at });
const otherKey = (at: number): TimerEvent => ({ type: "key", at, letter: false });
const letter = (at: number): TimerEvent => ({ type: "key", at, letter: true });
const show = (state: TimerState, now: number) => view(state, now, { update: "c", format: DEFAULT_FORMAT });
const blur = (at: number): TimerEvent => ({ type: "blur", at });

describe("timer without inspection", () => {
  it("starts on release after a 0.3s hold and stops on the next press", () => {
    const { effects } = run([down(0), up(300), down(10_300)], false);
    expect(effects).toEqual([{ type: "finish", ms: 10_000, penalty: "OK", inspectionMs: null }]);
  });

  it("does not start if space is let go before 0.3s", () => {
    const { state, effects } = run([down(0), up(299), down(5_000)], false);
    expect(effects).toEqual([]);
    expect(state.phase).toBe("holding");
  });

  it("shows 0.00 while held, with a ready cue once held long enough, then the running time in tenths", () => {
    expect(show(run([down(0)], false).state, 299)).toEqual({ text: "0.00", cue: "holding" });
    expect(show(run([down(0)], false).state, 300)).toEqual({ text: "0.00", cue: "ready" });
    expect(show(run([down(0), up(600)], false).state, 7_659)).toEqual({ text: "7.0", cue: "none" });
    expect(show(initialTimer, 0)).toEqual({ text: null, cue: "none" });
  });

  it("waits for the hold time the settings ask for", () => {
    expect(run([down(0), up(549)], { holdMs: 550 }).state.phase).toBe("idle");
    expect(run([down(0), up(550)], { holdMs: 550 }).state.phase).toBe("solving");
    expect(run([down(0), up(1)], { holdMs: 0 }).state.phase).toBe("solving");
    expect(show(run([down(0)], { holdMs: 1_000 }).state, 999).cue).toBe("holding");
  });

  it.each([
    ["u", "61.23 s as 1:01.23", "1:01.23"],
    ["c", "61.23 s in tenths", "1:01.2"],
    ["s", "61.23 s in whole seconds", "1:01"],
    ["i", "'solve' instead of the clock", "solve"],
    ["n", "'solve' instead of the clock", "solve"],
  ] as const)("in timer update mode %s shows %s", (update, _label, text) => {
    const { state } = run([down(0), up(300)], false);
    expect(view(state, 300 + 61_234, { update, format: DEFAULT_FORMAT }).text).toBe(text);
  });
});

describe("timer with inspection", () => {
  const inspecting = () => run([down(0), up(100)], true).state;

  it("counts down from 15 after one press, then shows +2 and DNF", () => {
    expect(show(inspecting(), 100).text).toBe("15");
    expect(show(inspecting(), 1_099).text).toBe("15");
    expect(show(inspecting(), 1_100).text).toBe("14");
    expect(show(inspecting(), 15_099).text).toBe("1");
    expect(show(inspecting(), 15_100).text).toBe("+2");
    expect(show(inspecting(), 17_099).text).toBe("+2");
    expect(show(inspecting(), 17_100).text).toBe("DNF");
  });

  it("calls out 8 and 12 seconds of inspection once each, even while holding", () => {
    const voices = (events: TimerEvent[]) =>
      run([down(0), up(100), ...events], true).effects.filter((e) => e.type === "voice");
    expect(voices([tick(5_000), tick(8_099)])).toEqual([]);
    expect(voices([tick(8_100), tick(8_200), tick(12_100), tick(12_500)])).toEqual([
      { type: "voice", seconds: 8 },
      { type: "voice", seconds: 12 },
    ]);
    expect(voices([down(7_000), tick(8_150), tick(12_150)])).toHaveLength(2);
    expect(voices([tick(13_000)])).toEqual([{ type: "voice", seconds: 12 }]);
  });

  it("says nothing once the solve has started", () => {
    const { effects } = run([down(0), up(100), down(1_000), up(1_400), tick(9_000), tick(13_000)], true);
    expect(effects.filter((e) => e.type === "voice")).toEqual([]);
  });

  it("can start inspection as space goes down, ignoring that press's release", () => {
    const { state } = run([down(0), up(400)], { inspection: "down" });
    expect(state).toMatchObject({ phase: "inspecting", inspectionAt: 0 });
    const { effects } = run([down(0), up(400), down(3_000), up(3_400), down(13_400)], { inspection: "down" });
    expect(effects).toEqual([{ type: "finish", ms: 10_000, penalty: "OK", inspectionMs: 3_400 }]);
  });

  it.each([
    ["inside 15s", 3_000, "OK"],
    ["between 15s and 17s", 15_200, "+2"],
    ["after 17s", 17_300, "DNF"],
  ] as const)("starts on a held release %s (pressed at %i ms) with penalty %s", (_label, downAt, penalty) => {
    const startAt = downAt + 600;
    const { effects } = run([down(0), up(100), down(downAt), up(startAt), down(startAt + 10_000)], true);
    expect(effects.filter((e) => e.type === "finish")).toEqual([
      { type: "finish", ms: 10_000, penalty, inspectionMs: startAt - 100 },
    ]);
  });

  it("goes back to the running countdown after a hold shorter than the hold time", () => {
    const { state } = run([down(0), up(100), down(3_000), up(3_200)], true);
    expect(show(state, 5_100).text).toBe("10");
  });

  it("keeps counting down while space is held, in the hold and then the ready colour", () => {
    const { state } = run([down(0), up(100), down(3_000)], true);
    expect(show(state, 3_200)).toEqual({ text: "12", cue: "holding" });
    expect(show(state, 3_300)).toEqual({ text: "12", cue: "ready" });
    expect(show(state, 15_200)).toEqual({ text: "+2", cue: "ready" });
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
      expect(effects).toEqual([{ type: "finish", ms: 10_000, penalty: "OK", inspectionMs: null }]);
    }
  });

  it.each([
    ["any", [true, true, true]],
    ["letters", [true, true, false]],
    ["space", [true, false, false]],
  ] as const)("with stop key '%s', stops on [space, a letter, another key]: %j", (stopKey, stops) => {
    const finished = (stop: TimerEvent) =>
      run([down(0), up(300), stop], { stopKey }).effects.some((e) => e.type === "finish");
    expect([finished(down(5_000)), finished(letter(5_000)), finished(otherKey(5_000))]).toEqual(stops);
  });

  it("always lets escape stop a running solve", () => {
    expect(run([down(0), up(300), escape(5_000)], { stopKey: "space" }).effects).toHaveLength(1);
  });

  it("never starts anything from a key other than space", () => {
    const idle = run([otherKey(0), tick(1_000)], false);
    expect(idle.state.phase).toBe("idle");
    const inspecting = run([down(0), up(100), otherKey(2_000)], true);
    expect(inspecting.state.phase).toBe("inspecting");
  });
});

describe("losing focus", () => {
  it("drops a hold without starting, back to idle or to the running inspection", () => {
    expect(run([down(0), blur(400), up(500)], false).state.phase).toBe("idle");
    const inspecting = run([down(0), up(100), down(2_000), blur(2_400)], true).state;
    expect(inspecting).toMatchObject({ phase: "inspecting", inspectionAt: 100 });
    expect(run([down(0), blur(50)], true).state.phase).toBe("idle");
  });

  it("leaves a running solve alone", () => {
    const { effects } = run([down(0), up(300), blur(1_000), down(10_300)], false);
    expect(effects).toEqual([{ type: "finish", ms: 10_000, penalty: "OK", inspectionMs: null }]);
  });
});

describe("recorded times", () => {
  it("are whole milliseconds, as cstimer stores them", () => {
    const { effects } = run([down(0), up(300.4), down(10_646.0000001)], false);
    expect(effects).toEqual([{ type: "finish", ms: 10_346, penalty: "OK", inspectionMs: null }]);
  });
});

describe("hands on camera", () => {
  const hands = (did: Extract<TimerEvent, { type: "hands" }>["did"], at: number): TimerEvent => ({
    type: "hands",
    at,
    did,
  });

  it("is ready with no further hold, and times from the lift to the landing", () => {
    expect(show(run([hands("ready", 1_000)], false).state, 1_000)).toEqual({ text: "0.00", cue: "ready" });
    const { state, effects } = run(
      [hands("ready", 1_000), hands("lifted", 2_000), hands("started", 2_000), hands("stopped", 14_340)],
      false,
    );
    expect(effects).toEqual([{ type: "finish", ms: 12_340, penalty: "OK", inspectionMs: null }]);
    expect(state.phase).toBe("idle");
  });

  it("drops the cue at the lift and shows no running clock until the start is confirmed, then one counted from the lift", () => {
    const lifted = run([hands("ready", 1_000), hands("lifted", 2_000)], false).state;
    expect(show(lifted, 2_400)).toEqual({ text: "0.00", cue: "none" });
    expect(show(run([hands("started", 2_000)], false, lifted).state, 2_700)).toEqual({ text: "0.7", cue: "none" });
    expect(run([hands("unready", 2_500)], false, lifted)).toEqual({ state: initialTimer, effects: [] });
    expect(show(run([hands("returned", 2_100)], false, lifted).state, 2_100)).toEqual({ text: "0.00", cue: "ready" });
  });

  it("lets space take over a ready timer at once, with its own hold and its own times", () => {
    const { effects } = run(
      [hands("ready", 1_000), down(1_500), hands("lifted", 1_600), hands("started", 1_600), up(1_900), down(5_000)],
      false,
    );
    expect(effects).toEqual([{ type: "finish", ms: 3_100, penalty: "OK", inspectionMs: null }]);
    expect(run([hands("ready", 1_000), up(1_100)], false).state.phase).toBe("holding");
  });

  it("holds the clock while the hands look like they are landing, lets it run on if they were not, and keeps the landing's own time", () => {
    const running = run([hands("ready", 0), hands("lifted", 1_000), hands("started", 1_000)], false).state;
    const landing = run([hands("landing", 6_000)], false, running).state;
    expect(show(landing, 6_000).text).toBe(show(running, 6_000).text);
    expect(show(landing, 6_900).text).toBe(show(running, 6_000).text);
    expect(show(run([hands("resumed", 7_000)], false, landing).state, 7_500).text).toBe(show(running, 7_500).text);
    expect(run([hands("stopped", 5_980)], false, landing).effects).toEqual([
      { type: "finish", ms: 4_980, penalty: "OK", inspectionMs: null },
    ]);
  });

  it("never stops a solve that space started, and lets any stop key end one the hands started", () => {
    expect(run([down(0), up(300), hands("stopped", 5_000)], false).state.phase).toBe("solving");
    const running = run([hands("ready", 0), hands("lifted", 1_000), hands("started", 1_000)], false).state;
    expect(run([down(9_000)], false, running).effects).toMatchObject([{ type: "finish", ms: 8_000 }]);
  });

  it("starts inspection as a press of space would, and counts on through ready, a lift that starts nothing, and Escape", () => {
    const inspecting = run([hands("ready", 0), hands("lifted", 1_000), hands("started", 1_000)], true).state;
    expect(show(inspecting, 4_000)).toEqual({ text: "12", cue: "none" });
    expect(show(run([hands("ready", 500)], { inspection: "down" }).state, 3_500).text).toBe("12");

    const ready = run([hands("ready", 5_000)], true, inspecting).state;
    expect(show(ready, 6_000)).toEqual({ text: "10", cue: "ready" });
    for (const undo of [[hands("unready", 6_000)], [hands("lifted", 6_000), hands("unready", 6_500)], [escape(6_000)]])
      expect(run(undo, true, ready).state).toEqual(inspecting);
    expect(run([escape(6_000), escape(6_100)], true, ready).state).toEqual(initialTimer);
    expect(run([tick(9_100)], true, ready).effects).toEqual([{ type: "voice", seconds: 8 }]);

    const late = run([hands("lifted", 16_500), hands("started", 16_500), hands("stopped", 26_500)], true, ready);
    expect(late.effects).toEqual([{ type: "finish", ms: 10_000, penalty: "+2", inspectionMs: 15_500 }]);
  });

  it("starts nothing from a lift the timer was not ready for", () => {
    expect(run([hands("started", 1_000), hands("stopped", 9_000)], false)).toEqual({
      state: initialTimer,
      effects: [],
    });
    expect(run([hands("ready", 0), escape(500), hands("started", 1_000)], false).state).toEqual(initialTimer);
  });
});
