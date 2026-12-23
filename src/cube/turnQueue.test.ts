import { createTurnQueue, MOVE_MS } from "./turnQueue";

function harness(maxBehind = 4) {
  const calls: string[] = [];
  const timers: { at: number; run: () => void }[] = [];
  let now = 0;
  const queue = createTurnQueue({
    apply: (move) => void calls.push(`turn ${move}`),
    skip: (moves) => void calls.push(`skip ${moves.join(" ")}`),
    wait: (ms, then) => {
      const timer = { at: now + ms, run: then };
      timers.push(timer);
      return () => void timers.splice(timers.indexOf(timer), 1);
    },
    maxBehind,
  });
  const advance = (ms: number) => {
    now += ms;
    for (let due = timers.find((t) => t.at <= now); due; due = timers.find((t) => t.at <= now)) {
      timers.splice(timers.indexOf(due), 1);
      due.run();
    }
  };
  return { queue, calls, advance };
}

describe("turn queue", () => {
  it("turns a move at once when the cube is still", () => {
    const { queue, calls } = harness();
    queue.push("R");
    expect(calls).toEqual(["turn R"]);
  });

  it("lets each turn finish before the next starts", () => {
    const { queue, calls, advance } = harness();
    queue.push("R");
    queue.push("U");
    queue.push("R'");
    expect(calls).toEqual(["turn R"]);
    advance(MOVE_MS - 1);
    expect(calls).toEqual(["turn R"]);
    advance(1);
    expect(calls).toEqual(["turn R", "turn U"]);
    advance(MOVE_MS);
    expect(calls).toEqual(["turn R", "turn U", "turn R'"]);
    advance(MOVE_MS);
    queue.push("U'");
    expect(calls.at(-1)).toBe("turn U'");
  });

  it("skips the oldest waiting moves when it falls too far behind", () => {
    const { queue, calls, advance } = harness(3);
    for (const move of ["R", "U", "R'", "U'", "F", "D"]) queue.push(move);
    expect(calls).toEqual(["turn R", "skip U", "skip R'"]);
    advance(MOVE_MS);
    advance(MOVE_MS);
    advance(MOVE_MS);
    expect(calls).toEqual(["turn R", "skip U", "skip R'", "turn U'", "turn F", "turn D"]);
  });

  it("forgets waiting moves when cleared", () => {
    const { queue, calls, advance } = harness();
    queue.push("R");
    queue.push("U");
    queue.clear();
    advance(MOVE_MS * 3);
    expect(calls).toEqual(["turn R"]);
    queue.push("F");
    expect(calls).toEqual(["turn R", "turn F"]);
  });
});
