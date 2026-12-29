import { byCase, triesFrom, withTries } from "./tries";

const at = (key: string, ms: number, time: number) => ({ key, ms, at: time });

describe("practice times", () => {
  it("reads back only times of cases it knows, oldest first", () => {
    expect(triesFrom("no")).toEqual([]);
    const saved = [
      at("PLL T", 1_500, 20),
      at("Cross", 2_000, 10),
      at("PLL Q", 1_000, 30),
      { key: "PLL T", ms: "1", at: 40 },
      null,
      { ...at("PLL T", 900, 50), dnf: true },
    ];
    expect(triesFrom(saved)).toEqual([
      at("Cross", 2_000, 10),
      at("PLL T", 1_500, 20),
      { ...at("PLL T", 900, 50), dnf: true },
    ]);
  });

  it("adds times without repeating one, and keeps the version it already has", () => {
    const mine = [at("PLL T", 1_500, 20)];
    expect(withTries(mine, [at("PLL T", 9_999, 20), at("PLL E", 2_000, 10)])).toEqual([
      at("PLL E", 2_000, 10),
      ...mine,
    ]);
  });

  it("sums up each case, the one practiced last first, and leaves failed tries out of the figures", () => {
    const tries = [
      at("PLL T", 3_000, 1),
      at("PLL E", 2_000, 2),
      ...[1_000, 1_200, 1_400, 1_600, 1_800].map((ms, i) => at("PLL T", ms, 3 + i)),
      { ...at("PLL T", 100, 9), dnf: true as const },
    ];
    const [first, second] = byCase(tries);
    expect(first).toMatchObject({ key: "PLL T", best: 1_000, mean: 10_000 / 6, lately: 1_400 });
    expect(first!.tries.map(({ at: time }) => time)).toEqual([9, 7, 6, 5, 4, 3, 1]);
    expect(second).toMatchObject({ key: "PLL E", best: 2_000, mean: 2_000, lately: null });
  });
});
