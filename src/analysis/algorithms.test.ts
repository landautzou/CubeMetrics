import { parseAlgorithms } from "./algorithms";

const LIST = {
  source: "jperm.net",
  fetched: "2026-12-22",
  sets: [
    {
      name: "2-Look OLL",
      cases: [
        { name: "Dot Shape", alg: "F R U R' U' F' f R U R' U' f'" },
        { name: "I-Shape", alg: "F R U R' U' F'" },
        { name: "L-Shape", alg: "f R U R' U' f'" },
        { name: "Sune", alg: "R U R' U R U2 R'" },
      ],
    },
    {
      name: "2-Look PLL",
      cases: [
        { name: "Headlights", alg: "R U R' U' R' F R2 U' R' U' R U R' F'" },
        { name: "Diagonal", alg: "F R U' R' U' R U R' F' R U R' U' R' F R F'" },
      ],
    },
    {
      name: "OLL",
      cases: [
        { name: "27", alg: "R U R' U R U2 R'" },
        { name: "45", alg: "F R U R' U' F'" },
      ],
    },
    {
      name: "PLL",
      cases: [
        { name: "T", alg: "R U R' U' R' F R2 U' R' U' R U R' F'" },
        { name: "Ua", alg: "M2 U M U2 M' U M2" },
      ],
    },
    { name: "F2L", cases: [{ name: "F2L 1", alg: "U R U' R'" }] },
  ],
};

describe("parseAlgorithms", () => {
  it("gives each case the key the step's case uses", () => {
    const { byCase } = parseAlgorithms(LIST)!;
    expect(Object.fromEntries(byCase)).toEqual({
      "EO dot": "F R U R' U' F' f R U R' U' f'",
      "EO line": "F R U R' U' F'",
      "EO L": "f R U R' U' f'",
      "CPLL adjacent": "R U R' U' R' F R2 U' R' U' R U R' F'",
      "CPLL diagonal": "F R U' R' U' R U R' F' R U R' U' R' F R F'",
      "OLL 27": "R U R' U R U2 R'",
      "OCLL 27": "R U R' U R U2 R'",
      "OLL 45": "F R U R' U' F'",
      "PLL T": "R U R' U' R' F R2 U' R' U' R U R' F'",
      "PLL Ua": "M2 U M U2 M' U M2",
      "EPLL Ua": "M2 U M U2 M' U M2",
      "F2L 1": "U R U' R'",
    });
  });

  it("keeps every algorithm in the list as a naming hint", () => {
    expect(parseAlgorithms(LIST)!.all).toHaveLength(11);
  });

  it.each([
    ["not an object", "jperm"],
    ["no sets", { source: "jperm.net" }],
    ["a case without an algorithm", { sets: [{ name: "OLL", cases: [{ name: "27" }] }] }],
    ["an algorithm that is not moves", { sets: [{ name: "OLL", cases: [{ name: "27", alg: "R Q" }] }] }],
  ])("refuses a list with %s", (_, raw) => {
    expect(parseAlgorithms(raw)).toBeNull();
  });
});
