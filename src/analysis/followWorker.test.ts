import { parseMoves, recentre } from "../cube/moves";
import { scrambleToFacelets } from "../cube/cube";
import { simulateReadings, turnsByCentre } from "../tracking/simulate";
import type { FromFollow, ToFollow } from "./followProtocol";

async function worker() {
  const said: FromFollow[] = [];
  const scope: { onmessage: ((event: { data: ToFollow }) => void) | null; postMessage: (m: FromFollow) => void } = {
    onmessage: null,
    postMessage: (message) => void said.push(message),
  };
  vi.stubGlobal("self", scope);
  vi.resetModules();
  await import("./followWorker");
  return { said, post: (data: ToFollow) => scope.onmessage!({ data }) };
}

function seen(made: string, from = 0) {
  const turns = turnsByCentre("", parseMoves(made), 500, 400);
  return simulateReadings({
    start: recentre(scrambleToFacelets("")),
    turns,
    end: turns.at(-1)!.at + 1_000,
    fps: 30,
    wrong: 0,
    hidden: 0,
    seed: 1,
  }).map((r) => ({ ...r, at: r.at + from }));
}

const following = (scramble: string, done: number, total: number): FromFollow => ({
  type: "scramble",
  scramble,
  state: { kind: "following", done, total },
});

afterEach(() => vi.unstubAllGlobals());

describe("the scramble follower's worker", () => {
  it("answers each batch of readings with where the scramble stands, and nothing before a scramble or for no readings", async () => {
    const { said, post } = await worker();
    const readings = seen("R U F'");
    post({ type: "readings", readings });
    expect(said).toEqual([]);
    post({ type: "start", scramble: "R U F'" });
    post({ type: "readings", readings: [] });
    expect(said).toEqual([]);
    for (let i = 0; i < readings.length; i += 8) post({ type: "readings", readings: readings.slice(i, i + 8) });
    expect(said).toHaveLength(Math.ceil(readings.length / 8));
    expect(said.at(-1)).toEqual(following("R U F'", 3, 3));
  });

  it("starts over with each scramble, whatever was made of the last one", async () => {
    const { said, post } = await worker();
    post({ type: "start", scramble: "R U F'" });
    post({ type: "readings", readings: seen("R U") });
    expect(said.at(-1)).toEqual(following("R U F'", 2, 3));
    post({ type: "start", scramble: "L D" });
    post({ type: "readings", readings: seen("L D", 20_000) });
    expect(said.at(-1)).toEqual(following("L D", 2, 2));
  });

  it("says why it cannot follow a scramble, stays quiet about it, and follows the next one", async () => {
    const { said, post } = await worker();
    post({ type: "start", scramble: "R Q" });
    expect(said).toEqual([{ type: "failed", scramble: "R Q", reason: expect.stringContaining("Q") }]);
    post({ type: "readings", readings: seen("R") });
    expect(said).toHaveLength(1);
    post({ type: "start", scramble: "R U" });
    post({ type: "readings", readings: seen("R U") });
    expect(said.at(-1)).toEqual(following("R U", 2, 2));
  });
});
