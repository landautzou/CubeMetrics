import { checkJson, kitReady, parseTiming, timingVerdict, type KitState } from "./kit";
import { CAMERA } from "../tracking/naming";

const HABITS = { uses: ["R", "U"], camera: CAMERA };
const LIST = { sets: [{ name: "PLL", cases: [{ name: "T", alg: "R U R' U' R' F R2 U' R' U' R U R' F'" }] }] };

describe("checkJson", () => {
  it("keeps a habits file and a J Perm list that parse", () => {
    expect(checkJson("habits", JSON.stringify(HABITS))).toEqual({ ok: true, value: HABITS });
    const list = checkJson("algorithms", JSON.stringify(LIST));
    expect(list.ok && list.value.byCase.get("PLL T")).toEqual(expect.any(String));
  });

  it("refuses a file that is not JSON, or not the file asked for, and says which file it wanted", () => {
    expect(checkJson("habits", "{not json")).toEqual({ ok: false, problem: expect.stringMatching(/habits file/) });
    expect(checkJson("habits", JSON.stringify(LIST))).toEqual({
      ok: false,
      problem: expect.stringMatching(/labels\.mjs habits/),
    });
    expect(checkJson("algorithms", JSON.stringify(HABITS))).toEqual({
      ok: false,
      problem: expect.stringMatching(/fetch-jperm/),
    });
  });
});

describe("timingVerdict", () => {
  it("keeps up when 8 frames read in less time than they last at 60 fps", () => {
    expect(timingVerdict({ ms: 94, frames: 8 })).toEqual({ keepsUp: true, text: expect.stringMatching(/94 ms/) });
  });

  it("names the Windows graphics setting when the reader cannot keep up", () => {
    const verdict = timingVerdict({ ms: 260, frames: 8 });
    expect(verdict.keepsUp).toBe(false);
    expect(verdict.text).toMatch(/cannot keep up/);
    expect(verdict.text).toMatch(/Windows Settings, System, Display, Graphics/);
    expect(verdict.text).toMatch(/High performance/);
  });
});

describe("parseTiming", () => {
  it("reads back a kept timing and refuses anything else", () => {
    expect(parseTiming({ ms: 94.5, frames: 8 })).toEqual({ ms: 94.5, frames: 8 });
    expect(parseTiming({ ms: "fast", frames: 8 })).toBeNull();
    expect(parseTiming(null)).toBeNull();
  });
});

describe("kitReady", () => {
  const kit: KitState = {
    reader: true,
    detector: true,
    algorithms: { byCase: new Map(), all: [] },
    habits: HABITS,
    timing: null,
    from: {},
  };

  it("is ready once both models and the habits are in, with or without the J Perm list", () => {
    expect(kitReady(kit)).toBe(true);
    expect(kitReady({ ...kit, algorithms: null })).toBe(true);
    expect(kitReady({ ...kit, detector: false })).toBe(false);
    expect(kitReady({ ...kit, habits: null })).toBe(false);
  });
});
