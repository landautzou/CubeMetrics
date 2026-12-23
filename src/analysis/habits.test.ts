import { habitsFrom, parseHabits } from "./habits";
import { CAMERA } from "../tracking/naming";

const KEYS = [
  "L U' R U2 y' l x' D U' d' R' U R U'",
  "R U R' U' r U r' F R F'",
  "M2 U M U2 M' U M2",
  "y R U R' U' R' F R2 U' R' U' R U R' F'",
];

describe("habitsFrom", () => {
  it("lists every layer the answer keys turn, once, with the camera", () => {
    const habits = habitsFrom(KEYS, CAMERA);
    expect(habits.uses).toEqual(["D", "F", "L", "M", "R", "U", "d", "l", "r", "x", "y"]);
    expect(habits.camera).toEqual(CAMERA);
  });

  it("refuses to make habits from no answer key", () => {
    expect(() => habitsFrom(["", "  "], CAMERA)).toThrow(/no answer key/);
  });
});

describe("parseHabits", () => {
  it("reads back what habitsFrom writes", () => {
    const habits = habitsFrom(KEYS, CAMERA);
    expect(parseHabits(JSON.parse(JSON.stringify(habits)))).toEqual(habits);
  });

  it.each([
    ["not an object", 3],
    ["no uses", { camera: CAMERA }],
    ["a layer that does not exist", { uses: ["Q"], camera: CAMERA }],
    ["a camera with too few numbers", { uses: ["R"], camera: { ...CAMERA, matrix: [1, 2] } }],
    ["a camera on a third side", { uses: ["R"], camera: { ...CAMERA, side: 2 } }],
  ])("refuses %s", (_, raw) => {
    expect(parseHabits(raw)).toBeNull();
  });
});
