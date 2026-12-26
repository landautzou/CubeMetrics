import { NOT_SEEN, NO_TURN, startAnalysis, type AnalysisKit, type Found } from "./analyse";
import { READ_PAST_STOP_MS, createSession, type SessionPorts, type StoppedSolve } from "./session";
import { scrambleToFacelets } from "../cube/cube";
import { parseMoves, recentre } from "../cube/moves";
import type { AnalysisRecord } from "../storage/solveStore";
import { CAMERA, heldPose } from "../tracking/naming";
import type { Reading } from "../tracking/readings";
import { simulateReadings, turnsByCentre } from "../tracking/simulate";

const SUNE = "R U R' U R U2 R'";
const T_PERM = "R U R' U' R' F R2 U' R' U' R U R' F'";
const SOLUTION = `${SUNE} U ${T_PERM}`;
const SCRAMBLE = parseMoves(SOLUTION)
  .reverse()
  .map((m) => (m.endsWith("2") ? m : m.endsWith("'") ? m.slice(0, -1) : `${m}'`))
  .join(" ");
const KIT: AnalysisKit = { habits: { uses: ["R", "U", "F"], camera: CAMERA }, algorithms: [] };
const OFFSET = 10_000;
const LATENCY = 5;
const START = 800;

function solveReadings(solution: string, until?: number): Reading[] {
  const turns = turnsByCentre(SCRAMBLE, parseMoves(solution));
  const pose = heldPose(CAMERA, scrambleToFacelets(""));
  return simulateReadings({
    start: recentre(scrambleToFacelets(SCRAMBLE)),
    turns,
    end: until ?? (turns.at(-1)?.at ?? 0) + 1000,
    fps: 30,
    wrong: 0,
    hidden: 0,
    seed: 3,
  }).map((r) => ({ ...r, pose }));
}

const base = (id: number, ms: number): AnalysisRecord => ({
  id,
  solveStart: 1_797_000_000_000,
  inspectionStart: null,
  ms,
  penalty: "OK",
  videoStart: null,
  outcome: "none",
  colour: null,
  hold: [],
  reason: null,
  read: null,
  moves: [],
  steps: [],
});

const FOUND: Found = { outcome: "full", colour: null, hold: [], moves: [], steps: [] };

function harness(options: { save?: (record: AnalysisRecord) => Promise<void>; found?: Found } = {}) {
  const sent: number[] = [];
  const pushed: Reading[] = [];
  const statuses: string[] = [];
  const waits: (() => void)[] = [];
  let analysis: ReturnType<typeof startAnalysis> | null = null;
  let finishReading = 0;
  const ports: SessionPorts<number> = {
    read: (frame) => void sent.push(frame),
    finishReading: () => void finishReading++,
    startSearch: (scramble) => void (analysis = startAnalysis(scramble, KIT)),
    push: (readings) => {
      pushed.push(...readings);
      if (options.found) return;
      for (const reading of readings) analysis!.push(reading);
    },
    finishSearch: (start, stop) => {
      if (options.found) return session.analysed({ ok: true, found: options.found });
      const ending = analysis!.ending(stop);
      const result = analysis!.finish(start, ending);
      queueMicrotask(() => {
        session.judged(ending);
        session.analysed(result);
      });
    },
    penalise: vi.fn<SessionPorts<number>["penalise"]>(),
    save: vi.fn<SessionPorts<number>["save"]>(options.save ?? (async () => {})),
    wait: (_, then) => void waits.push(then),
    report: vi.fn<SessionPorts<number>["report"]>(),
    changed: (state) => {
      if (statuses.at(-1) !== state.now.status) statuses.push(state.now.status);
    },
  };
  const session = createSession(ports);
  const show = (readings: readonly Reading[]) =>
    readings.map((r, i) => session.frame(i, r.at, r.at + OFFSET + LATENCY));
  const stoppedAt = (cameraAt: number) => cameraAt + OFFSET + LATENCY;
  const stop = (id: number, cameraStop: number): StoppedSolve => ({
    base: base(id, stoppedAt(cameraStop) - stoppedAt(START)),
    stoppedAt: stoppedAt(cameraStop),
  });
  return { session, ports, sent, pushed, statuses, waits, show, stop, finishes: () => finishReading };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const FILMED = 4_000;

function film(made: ReturnType<typeof harness>, options: { id: number; clock?: number; later?: number }) {
  const { session, stop } = made;
  const { id, clock = 0, later = 0 } = options;
  const at = Array.from({ length: 121 }, (_, i) => Math.round((i * FILMED) / 120));
  const stoppedAt = FILMED - READ_PAST_STOP_MS - 100;
  const show = (times: number[]) =>
    times.map((t, i) => session.frame(i, t + clock, t + later + OFFSET + LATENCY + (i % 7 === 3 ? 0 : 60)));
  show(at.filter((t) => t <= stoppedAt));
  const solve = stop(id, stoppedAt);
  session.stop({ ...solve, stoppedAt: solve.stoppedAt + later });
  const taken = show(at.filter((t) => t > stoppedAt)).filter(Boolean).length;
  return { taken, readings: at.map((t) => ({ ...solveReadings("", 1)[0]!, at: t + clock })) };
}

const WANTED_AFTER_STOP = 15;

describe("analysis session", () => {
  it("reads from the arm to half a second past the stop, then saves the moves, steps and cases of the solve", async () => {
    const readings = solveReadings(SOLUTION);
    const { session, ports, sent, statuses, show, stop, finishes } = harness();
    session.ready();
    session.arm(SCRAMBLE);
    const stoppedAt = readings.at(-1)!.at - 80 - READ_PAST_STOP_MS;
    const cut = stoppedAt + READ_PAST_STOP_MS;
    const late = readings.findIndex((r) => r.at > cut) - 2;
    show(readings.slice(0, late));
    session.stop(stop(7, stoppedAt));
    expect(finishes()).toBe(0);
    const afterStop = show(readings.slice(late));
    expect(afterStop.slice(0, 2)).toEqual([true, true]);
    expect(afterStop.slice(2)).not.toContain(true);
    expect(sent).toHaveLength(readings.filter((r) => r.at <= cut).length);
    expect(finishes()).toBe(1);
    session.readings(readings.filter((r) => r.at <= cut));
    session.finished();
    await settle();
    expect(statuses).toEqual(["idle", "reading", "finishing", "done"]);
    const record = vi.mocked(ports.save).mock.calls[0]![0];
    expect(record).toMatchObject({ id: 7, outcome: "full", colour: "D", videoStart: -START, ending: "solved" });
    expect(record.moves.map((m) => m.move).join(" ")).toBe(SOLUTION);
    expect(record.steps.slice(-2).map((s) => s.case)).toEqual(["OLL 27", "PLL T"]);
    expect(ports.penalise).not.toHaveBeenCalled();
    expect(session.state.now).toEqual({ status: "done", record });
  });

  it("finds the last turn when the timer stops right after it", async () => {
    const turns = turnsByCentre(SCRAMBLE, parseMoves(SOLUTION));
    const readings = solveReadings(SOLUTION);
    const stoppedAt = turns.at(-1)!.at + 100;
    const { session, ports, show, stop } = harness();
    session.ready();
    session.arm(SCRAMBLE);
    show(readings.filter((r) => r.at <= stoppedAt));
    session.stop(stop(8, stoppedAt));
    const after = show(readings.filter((r) => r.at > stoppedAt));
    expect(after.filter(Boolean)).toHaveLength(
      readings.filter((r) => r.at > stoppedAt && r.at <= stoppedAt + READ_PAST_STOP_MS).length,
    );
    session.readings(readings.filter((r) => r.at <= stoppedAt + READ_PAST_STOP_MS));
    session.finished();
    await settle();
    const record = vi.mocked(ports.save).mock.calls[0]![0];
    expect(record.outcome).toBe("full");
    expect(record.moves.map((m) => m.move).join(" ")).toBe(SOLUTION);
  });

  it.each([
    ["one turn", 1, "+2"],
    ["three turns", 3, "DNF"],
  ])(
    "reports a solve stopped %s from solved, even when the cube is finished after the stop",
    async (_, short, ending) => {
      const turns = turnsByCentre(SCRAMBLE, parseMoves(SOLUTION), 1000, 500);
      const readings = simulateReadings({
        start: recentre(scrambleToFacelets(SCRAMBLE)),
        turns,
        end: turns.at(-1)!.at + 1000,
        fps: 30,
        wrong: 0,
        hidden: 0,
        seed: 3,
      });
      const stoppedAt = turns.at(-1 - short)!.at + 120;
      const seen = readings.filter((r) => r.at <= stoppedAt + READ_PAST_STOP_MS);
      const { session, ports, show, stop } = harness();
      session.ready();
      session.arm(SCRAMBLE);
      show(readings.filter((r) => r.at <= stoppedAt));
      session.stop(stop(9, stoppedAt));
      show(readings.filter((r) => r.at > stoppedAt));
      session.readings(seen);
      session.finished();
      await settle();
      expect(ports.penalise).toHaveBeenCalledExactlyOnceWith({ id: 9, was: "OK", ending });
      expect(vi.mocked(ports.save).mock.calls[0]![0].ending).toBe(ending);
    },
  );

  it("reports an ending the camera could not tell, and keeps that with the solve", async () => {
    const readings = solveReadings(SOLUTION);
    const stoppedAt = readings.at(-1)!.at - READ_PAST_STOP_MS - 50;
    const seen = readings.filter((r) => r.at <= stoppedAt - 100);
    const { session, ports, show, stop } = harness();
    session.ready();
    session.arm(SCRAMBLE);
    show(readings.filter((r) => r.at <= stoppedAt));
    session.stop(stop(9, stoppedAt));
    show(readings.filter((r) => r.at > stoppedAt));
    session.readings(seen);
    session.finished();
    await settle();
    expect(ports.penalise).toHaveBeenCalledExactlyOnceWith({ id: 9, was: "OK", ending: "unsure" });
    expect(vi.mocked(ports.save).mock.calls[0]![0].ending).toBe("unsure");
  });

  it("saves a solve whose cube was not seen as failed, with why and how much the camera gave", async () => {
    const frames = solveReadings(SOLUTION);
    const { session, ports, statuses, show, stop } = harness();
    session.ready();
    session.arm(SCRAMBLE);
    show(frames);
    session.stop(stop(3, 3000));
    show([{ ...solveReadings("", 10)[0]!, at: 9000 }]);
    session.finished();
    await settle();
    expect(statuses).toEqual(["idle", "reading", "finishing", "failed"]);
    expect(session.state.now).toEqual({ status: "failed", reason: NOT_SEEN });
    expect(vi.mocked(ports.save).mock.calls[0]![0]).toMatchObject({
      id: 3,
      outcome: "failed",
      reason: NOT_SEEN,
      read: { frames: frames.length, seen: 0, seconds: (frames.at(-1)!.at - frames[0]!.at) / 1000 },
    });
    expect(ports.report).toHaveBeenCalledExactlyOnceWith(NOT_SEEN);
    expect(ports.penalise).not.toHaveBeenCalled();
  });

  it("saves a solve stopped before any turn as failed, counting the frames that saw the cube", async () => {
    const still = solveReadings("", 2000);
    const { session, ports, show, stop } = harness();
    session.ready();
    session.arm(SCRAMBLE);
    show(still);
    session.stop(stop(4, 1900));
    session.readings(still.filter((r) => r.at <= 1900));
    show([{ ...still.at(-1)!, at: 1900 + READ_PAST_STOP_MS + 100 }]);
    session.finished();
    await settle();
    expect(session.state.now).toEqual({ status: "failed", reason: NO_TURN });
    expect(vi.mocked(ports.save).mock.calls[0]![0]).toMatchObject({
      id: 4,
      outcome: "failed",
      reason: NO_TURN,
      read: { seen: still.filter((r) => r.at <= 1900).length },
    });
    expect(vi.mocked(ports.save).mock.calls[0]![1]?.at).toEqual(still.filter((r) => r.at <= 1900).map((r) => r.at));
    expect(ports.report).toHaveBeenCalledWith(NO_TURN);
  });

  it("counts the frames the reader read apart from the frames it skipped while behind", async () => {
    const still = solveReadings("", 2000);
    const { session, ports, show, stop } = harness();
    session.ready();
    session.arm(SCRAMBLE);
    show(still);
    session.stop(stop(5, 1900));
    session.readings(still.filter((r) => r.at <= 1900).slice(0, 20), 25);
    show([{ ...still.at(-1)!, at: 1900 + READ_PAST_STOP_MS + 100 }]);
    session.finished();
    await settle();
    expect(vi.mocked(ports.save).mock.calls[0]![0]).toMatchObject({ read: { read: 25, seen: 20 } });
  });

  it("stops waiting for frames after the stop when the camera stalls", () => {
    const { session, show, stop, waits, finishes } = harness();
    session.ready();
    session.arm(SCRAMBLE);
    show(solveReadings("", 1000));
    session.stop(stop(5, 2000));
    expect(finishes()).toBe(0);
    waits.forEach((then) => then());
    expect(finishes()).toBe(1);
    expect(session.state.now.status).toBe("finishing");
  });

  it("drops what was read for a solve the timer gave up on, and reads the next one", () => {
    const readings = solveReadings("", 1000);
    const { session, pushed, show, finishes } = harness();
    session.ready();
    session.arm(SCRAMBLE);
    show(readings);
    session.cancel();
    expect(session.state.now.status).toBe("idle");
    expect(finishes()).toBe(1);
    session.arm(SCRAMBLE);
    session.readings(readings.slice(0, 8));
    session.finished();
    session.readings(readings.slice(8, 16));
    expect(pushed).toEqual(readings.slice(8, 16));
  });

  it("drops the readings of two cancelled starts in a row, and keeps those of the solve that follows", async () => {
    const made = harness({ found: FOUND });
    const { session, ports, pushed, show, finishes } = made;
    const cancelled = solveReadings("", 300);
    session.ready();
    for (let start = 0; start < 2; start++) {
      session.arm(SCRAMBLE);
      show(cancelled);
      session.cancel();
    }
    session.arm(SCRAMBLE);
    const { readings } = film(made, { id: 6, clock: 1_000, later: 1_000 });
    expect(finishes()).toBe(3);
    for (let start = 0; start < 2; start++) {
      session.readings(cancelled);
      session.finished();
    }
    expect(ports.save).not.toHaveBeenCalled();
    session.readings(readings);
    session.finished();
    await settle();
    expect(pushed).toEqual(readings);
    expect(vi.mocked(ports.save).mock.calls[0]![0]).toMatchObject({ id: 6, read: { seen: readings.length } });
  });

  it("asks the reader for nothing when a start is cancelled before the camera gave a frame", () => {
    const { session, show, finishes, pushed } = harness({ found: FOUND });
    const readings = solveReadings("", 300);
    session.ready();
    session.arm(SCRAMBLE);
    session.cancel();
    session.arm(SCRAMBLE);
    show(readings);
    session.readings(readings);
    expect(finishes()).toBe(0);
    expect(pushed).toEqual(readings);
  });

  it("times each of two solves in a row by the frames that came quickest, whatever others were held up by", async () => {
    const made = harness({ found: FOUND });
    const { session, ports, waits, finishes } = made;
    session.ready();
    for (const [id, later] of [
      [1, 0],
      [2, 60_000],
    ] as const) {
      session.arm(SCRAMBLE);
      const { taken, readings } = film(made, { id, clock: later, later });
      expect(taken).toBe(WANTED_AFTER_STOP);
      waits[0]!();
      expect(finishes()).toBe(id);
      session.readings(readings);
      session.finished();
      await settle();
    }
    const [first, second] = vi.mocked(ports.save).mock.calls.map(([record]) => record);
    expect(first).toMatchObject({ id: 1, outcome: "full", videoStart: -START });
    expect(second).toEqual({ ...first, id: 2 });
    expect(session.state.now.status).toBe("done");
  });

  it("ignores the wait of a solve already saved when the next one has just stopped", async () => {
    const made = harness({ found: FOUND });
    const { session, show, stop, waits, finishes } = made;
    session.ready();
    session.arm(SCRAMBLE);
    film(made, { id: 1 });
    session.finished();
    await settle();
    session.arm(SCRAMBLE);
    show(solveReadings("", 1_000).map((r) => ({ ...r, at: r.at + 5_000 })));
    session.stop(stop(2, 6_000));
    waits[0]!();
    expect(finishes()).toBe(1);
    waits[1]!();
    expect(finishes()).toBe(2);
  });

  it("keeps the times of a solve filmed after the camera's clock started again", async () => {
    const made = harness({ found: FOUND });
    const { session, ports, show } = made;
    session.ready();
    show(solveReadings("", 200).map((r) => ({ ...r, at: r.at + 90_000 })));
    session.arm(SCRAMBLE);
    const { taken } = film(made, { id: 2, later: 100_000 });
    session.finished();
    await settle();
    expect(vi.mocked(ports.save).mock.calls[0]![0].videoStart).toBe(-START);
    expect(taken).toBe(WANTED_AFTER_STOP);
  });

  it("says how long the camera paused during a solve", async () => {
    const { session, ports, show, stop } = harness({ found: FOUND });
    session.ready();
    session.arm(SCRAMBLE);
    show(solveReadings("", 3_000).filter((r) => r.at <= 1_000 || r.at >= 2_400));
    session.stop(stop(4, 2_000));
    session.finished();
    show([{ ...solveReadings("", 1)[0]!, at: 3_100 }]);
    session.finished();
    await settle();
    expect(vi.mocked(ports.save).mock.calls[0]![0].read!.longestGapMs).toBe(1_400);
  });

  it("fails a stopped solve when the reader breaks before it is read, and saves nothing for it", async () => {
    const made = harness({ found: FOUND });
    const { session, ports, waits } = made;
    session.ready();
    session.arm(SCRAMBLE);
    const { readings } = film(made, { id: 7 });
    session.broken("out of memory");
    waits[0]!();
    session.readings(readings);
    session.finished();
    await settle();
    expect(session.state.now).toEqual({ status: "failed", reason: "out of memory" });
    expect(ports.save).not.toHaveBeenCalled();
    expect(ports.report).toHaveBeenCalledExactlyOnceWith("out of memory");
  });

  it("still answers for a stopped try of the trainer when the reader breaks before it is read", () => {
    const made = harness({ found: FOUND });
    const { session, ports } = made;
    const drill = { key: "PLL T", step: "pll", colour: "U" } as const;
    session.ready();
    session.arm(SCRAMBLE, drill);
    film(made, { id: 7 });
    session.broken("out of memory");
    expect(ports.save).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: 7, outcome: "failed", reason: "out of memory" }),
      null,
      drill,
    );
  });

  it("says at the arm that the last solve is still being analysed, and finishes that one", async () => {
    const readings = solveReadings(SOLUTION);
    const { session, ports, show, stop, waits } = harness();
    session.ready();
    session.arm(SCRAMBLE);
    show(readings);
    session.stop(stop(7, readings.at(-1)!.at - 80 - READ_PAST_STOP_MS));
    waits[0]!();
    session.readings(readings);
    session.arm(SCRAMBLE);
    expect(ports.report).toHaveBeenCalledWith(expect.stringMatching(/still being analysed/));
    session.finished();
    await settle();
    expect(vi.mocked(ports.save).mock.calls[0]![0]).toMatchObject({ id: 7, outcome: "full" });
  });

  it("gives the turn search nothing that is read after a solve was handed over", () => {
    const made = harness();
    const { session, pushed } = made;
    session.ready();
    session.arm(SCRAMBLE);
    const { readings } = film(made, { id: 1 });
    session.readings(readings);
    session.finished();
    session.readings(readings.slice(-2));
    expect(pushed).toHaveLength(readings.length);
  });

  it("says at the arm that a reader still starting cannot read this solve", () => {
    const { session, ports, show } = harness();
    session.arm(SCRAMBLE);
    expect(session.state.now).toEqual({ status: "failed", reason: expect.stringMatching(/still starting/) });
    expect(ports.report).toHaveBeenCalledTimes(1);
    expect(show(solveReadings("", 100))).not.toContain(true);
  });

  it("fails the solve when the reader breaks, and says so once", () => {
    const { session, ports } = harness();
    session.ready();
    session.arm(SCRAMBLE);
    session.broken("The graphics card was lost");
    session.arm(SCRAMBLE);
    expect(session.state.now).toEqual({ status: "failed", reason: "The graphics card was lost" });
    expect(ports.report).toHaveBeenCalledTimes(1);
  });

  it("fails and says why when the analysis cannot be saved", async () => {
    const readings = solveReadings(SOLUTION);
    const { session, ports, show, stop } = harness({ save: async () => Promise.reject(new Error("disk full")) });
    session.ready();
    session.arm(SCRAMBLE);
    const stoppedAt = readings.at(-1)!.at - READ_PAST_STOP_MS - 50;
    show(readings.filter((r) => r.at <= stoppedAt));
    session.stop(stop(9, stoppedAt));
    show(readings.filter((r) => r.at > stoppedAt));
    session.readings(readings.filter((r) => r.at <= stoppedAt + READ_PAST_STOP_MS));
    session.finished();
    await settle();
    expect(session.state.now).toEqual({ status: "failed", reason: expect.stringMatching(/disk full/) });
    expect(ports.report).toHaveBeenCalledWith(expect.stringMatching(/disk full/));
  });
});
