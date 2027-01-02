import { analysisFor } from "../storage/library";
import type { AnalysisRecord, SavedSolve } from "../storage/solveStore";
import type { Penalty } from "../stats/stats";
import { contentOf, keyOf, printOf } from "./content";
import { newJournal, type Journal } from "./journal";
import { syncSolves, type Row, type SolveServer, type Upload } from "./solves";

function fakeServer() {
  const rows = new Map<string, Upload & { seq: number }>();
  let seq = 0;
  let saves = 0;
  let failing = false;
  const server: SolveServer = {
    changes: async (after, notFrom) => {
      const newer = [...rows.values()].filter((row) => row.seq > after && row.device !== notFrom);
      return JSON.parse(JSON.stringify(newer.sort((a, b) => a.seq - b.seq).slice(0, 3))) as Row[];
    },
    save: async (batch) => {
      if (failing) throw new Error("offline");
      for (const row of batch) rows.set(row.key, { ...(JSON.parse(JSON.stringify(row)) as Upload), seq: ++seq });
      saves += batch.length;
    },
  };
  const alive = () => [...rows.values()].filter(({ deleted }) => !deleted);
  return { server, rows, alive, saves: () => saves, fail: (now: boolean) => void (failing = now) };
}

const analysed = (id: number, moves: number): AnalysisRecord => ({
  ...analysisFor({ id, ms: 1000, penalty: "OK" }, 5000, null),
  outcome: "full",
  moves: Array.from({ length: moves }, (_, i) => ({ move: "R", at: i })),
});

let devices = 0;
function computer(server: SolveServer, start: SavedSolve[] = []) {
  let solves = start;
  let analyses = new Map<number, AnalysisRecord>();
  let journal: Journal = newJournal("me", `d${++devices}`);
  let deleted: string[] = [];
  const nextId = () => solves.reduce((max, { id }) => Math.max(max, id), 0) + 1;
  const set = (id: number, change: Partial<SavedSolve>) =>
    void (solves = solves.map((s) => (s.id === id ? { ...s, ...change } : s)));
  return {
    all: () => solves,
    seen: () => solves.map((s) => printOf([contentOf(s), analyses.get(s.id)?.moves.length ?? 0])).sort(),
    find: (ms: number) => solves.find((s) => s.ms === ms),
    add: (ms: number, more: Partial<SavedSolve> = {}) => {
      const solve: SavedSolve = {
        id: nextId(),
        ms,
        penalty: "OK",
        scramble: `S${ms}`,
        date: 1_700_000_000 + ms,
        ...more,
      };
      solves = [...solves, solve];
      return solve.id;
    },
    set,
    analyse: (id: number, moves: number) => void analyses.set(id, analysed(id, moves)),
    remove: (id: number) => {
      deleted.push(keyOf(solves.find((s) => s.id === id)!));
      solves = solves.filter((s) => s.id !== id);
    },
    loseEverything: () => {
      solves = [];
      analyses = new Map();
    },
    sync: async () => {
      const sent = [...deleted];
      let left = 0;
      ({ journal, left } = await syncSolves({
        server,
        journal,
        deleted: () => sent,
        newDevice: () => `d${++devices}`,
        onJournal: (now) => (journal = now),
        local: {
          load: async () => solves,
          analyses: async () => [...analyses.values()],
          take: async ({ add, update, remove }) => {
            const gone = new Set(remove.map(({ id }) => id));
            solves = solves.filter(({ id }) => !gone.has(id));
            for (const { solve, analysis } of update) {
              solves = solves.map((s) => (s.id === solve.id ? solve : s));
              if (analysis) analyses.set(solve.id, analysis);
            }
            for (const { solve, analysis } of add) {
              const id = nextId();
              solves = [...solves, { ...solve, id, imported: true }];
              if (analysis) analyses.set(id, { ...analysis, id });
            }
          },
        },
      }));
      deleted = deleted.filter((key) => !sent.includes(key));
      return left;
    },
  };
}

describe("syncing solves", () => {
  it("brings two computers to the same list at the first sign-in, and skips the solves both already have", async () => {
    const { server, alive } = fakeServer();
    const [a, b] = [computer(server), computer(server)];
    for (const ms of [1, 2, 3, 4, 5]) a.add(ms);
    for (const ms of [4, 5, 6]) b.add(ms);
    await a.sync();
    await b.sync();
    await a.sync();
    expect(a.seen()).toEqual(b.seen());
    expect(a.all()).toHaveLength(6);
    expect(alive()).toHaveLength(6);
  });

  it("sends nothing again when nothing changed", async () => {
    const { server, saves } = fakeServer();
    const [a, b] = [computer(server), computer(server)];
    a.analyse(a.add(1, { comment: "" }), 4);
    a.add(2, { wrongScramble: true, firstScramble: "U" });
    for (const one of [a, b, a, b, a]) await one.sync();
    expect(saves()).toBe(2);
    expect(b.seen()).toEqual(a.seen());
  });

  it("carries a changed penalty, comment, scramble and a later analysis to the other computer, under the same solve", async () => {
    const { server } = fakeServer();
    const [a, b] = [computer(server), computer(server)];
    const id = a.add(1);
    await a.sync();
    await b.sync();
    a.set(id, { penalty: "+2", session: "Slow", comment: "slip", scramble: "U2", firstScramble: "S1" });
    a.analyse(id, 9);
    await a.sync();
    await b.sync();
    expect(b.all()).toHaveLength(1);
    expect(b.find(1)).toMatchObject({ penalty: "+2", session: "Slow", comment: "slip", scramble: "U2" });
    expect(b.seen()).toEqual(a.seen());
  });

  it("keeps an analysis when only the other computer has one, whatever else was changed", async () => {
    const { server } = fakeServer();
    const [a, b] = [computer(server), computer(server)];
    const id = a.add(1);
    await a.sync();
    await b.sync();
    a.analyse(id, 9);
    b.set(b.find(1)!.id, { comment: "mine" });
    for (const one of [a, b, a]) await one.sync();
    expect(a.find(1)).toMatchObject({ comment: "mine" });
    expect(a.seen()).toEqual(b.seen());
    expect(b.seen()).toEqual([printOf([contentOf(b.find(1)!), 9])]);
  });

  it("deletes a solve on every computer, and takes it back when it is imported again", async () => {
    const { server } = fakeServer();
    const [a, b] = [computer(server), computer(server)];
    const id = a.add(1);
    a.add(2);
    await a.sync();
    await b.sync();
    a.remove(id);
    await a.sync();
    await b.sync();
    expect(b.all().map(({ ms }) => ms)).toEqual([2]);
    a.add(1);
    for (const one of [a, b, a]) await one.sync();
    expect(
      b
        .all()
        .map(({ ms }) => ms)
        .sort(),
    ).toEqual([1, 2]);
    expect(a.seen()).toEqual(b.seen());
  });

  it("fetches everything again when the browser lost its solves, instead of deleting them everywhere", async () => {
    const { server, alive } = fakeServer();
    const [a, b] = [computer(server), computer(server)];
    for (const ms of [1, 2, 3, 4]) a.add(ms);
    await a.sync();
    a.loseEverything();
    await a.sync();
    await b.sync();
    expect(a.all()).toHaveLength(4);
    expect(b.seen()).toEqual(a.seen());
    expect(alive()).toHaveLength(4);
  });

  it("sends what is left after the connection was lost half way", async () => {
    const { server, fail, alive } = fakeServer();
    const a = computer(server);
    a.add(1);
    const gone = a.add(2);
    await a.sync();
    a.add(3);
    a.remove(gone);
    fail(true);
    await expect(a.sync()).rejects.toThrow("offline");
    fail(false);
    await a.sync();
    expect(
      alive()
        .map(({ solve }) => solve!.ms)
        .sort(),
    ).toEqual([1, 3]);
  });

  it("leaves out a solve the server would refuse, says so, and sends the others", async () => {
    const { server, alive } = fakeServer();
    const a = computer(server);
    a.add(1, { comment: "x".repeat(40_000) });
    a.add(2, { comment: "half a smiley \ud83d" });
    a.add(3, { comment: "a whole one \u{1f600}" });
    expect(await a.sync()).toBe(2);
    expect(alive().map(({ solve }) => solve!.ms)).toEqual([3]);
  });

  it("skips a row it cannot read and leaves it on the server", async () => {
    const { server, rows } = fakeServer();
    rows.set("odd", { key: "odd", device: "x", deleted: false, solve: { ms: "?" } as never, analysis: null, seq: 0.5 });
    const a = computer(server);
    a.add(1);
    await a.sync();
    expect(a.all()).toHaveLength(1);
    expect(rows.get("odd")!.deleted).toBe(false);
  });

  it("ends with three computers alike and quiet after random changes in random order", async () => {
    let random = 7;
    const roll = (n: number) => (random = (random * 48271) % 2147483647) % n;
    for (let round = 0; round < 40; round++) {
      const { server, saves } = fakeServer();
      const all = [computer(server), computer(server), computer(server)];
      for (let step = 0; step < 60; step++) {
        const one = all[roll(3)]!;
        const some = one.all()[roll(Math.max(1, one.all().length))];
        const what = roll(7);
        if (what === 0) one.add(1 + roll(30));
        else if (what === 1 && some) one.set(some.id, { penalty: (["OK", "+2", "DNF"] as Penalty[])[roll(3)]! });
        else if (what === 2 && some) one.set(some.id, { comment: ["", "a", "b"][roll(3)]! });
        else if (what === 3 && some) one.remove(some.id);
        else if (what === 4 && some) one.analyse(some.id, 1 + roll(5));
        else if (what === 5 && roll(8) === 0) one.loseEverything();
        else await one.sync();
      }
      for (let i = 0; i < 3; i++) for (const one of all) await one.sync();
      const before = saves();
      for (const one of all) await one.sync();
      expect(saves(), `round ${round} is quiet`).toBe(before);
      const keys = (one: (typeof all)[0]) => [...new Set(one.all().map(keyOf))].sort();
      expect(keys(all[1]!), `round ${round}`).toEqual(keys(all[0]!));
      expect(keys(all[2]!), `round ${round}`).toEqual(keys(all[0]!));
    }
  });
});
