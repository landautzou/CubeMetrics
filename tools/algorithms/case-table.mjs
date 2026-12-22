// Builds src/tracking/caseTable.ts from the local J Perm list (clips/algorithms/jperm.json, written by fetch-jperm.mjs).
// The table keeps only patterns with their numbers and names. No algorithm goes into it: each algorithm is used here
// only to set up its case on a solved cube, and the list itself never leaves this computer.
//
// A case's pattern is the cube before its algorithm, read by the functions in src/tracking/cases.ts, so the app and
// this table cannot disagree. The cube is first turned so the top colour is up. Last-layer patterns ignore turns of the
// top layer and which side faces you; an F2L pattern is the place of the slot's corner and edge, seen with that slot at
// front right, ignoring top-layer turns.
//
// Numbers and names:
// - OLL: J Perm names each OLL case by its standard number, 1 to 57 (the numbering cubing sites share, from the
//   speedsolving.com wiki to SpeedCubeDB). The number is read from that name. The table must hold 1 to 57 once each,
//   from 57 different patterns.
// - PLL: J Perm's names (Aa, Ab, E, F, Ga ... Z). The table must hold 21 different patterns.
// - Two-look OLL edges: J Perm's "Dot Shape", "L-Shape" and "I-Shape" become dot, L and line. Its corner cases are
//   OLL 21 to 27, so the second look of a two-look OLL is named from the OLL table.
// - Two-look PLL corners: J Perm's "Headlights" and "Diagonal" become adjacent and diagonal. Its edge cases are PLLs.
// - F2L: "F2L 1" to "F2L 41", the standard numbering, from the list's F2L set (see fetch-jperm.mjs).
//
// Run by hand from the repository root: node tools/algorithms/case-table.mjs [jperm.json]
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import * as prettier from "prettier";

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith(".")) return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const { frame, ollPattern, eoPattern, pllPattern, cpllPattern, slotPatterns } =
  await import("../../src/tracking/cases.ts");
const { applyMoves, parseMoves } = await import("../../src/cube/moves.ts");

const input = resolve(process.argv[2] ?? "clips/algorithms/jperm.json");
const output = resolve("src/tracking/caseTable.ts");
const SOLVED = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";
const EO_NAMES = { "Dot Shape": "dot", "L-Shape": "L", "I-Shape": "line" };
const CPLL_NAMES = { Headlights: "adjacent", Diagonal: "diagonal" };

const list = JSON.parse(readFileSync(input, "utf8"));
const set = (name) => {
  const found = list.sets.find((s) => s.name === name);
  if (!found) throw new Error(`${input} has no "${name}" set; rerun fetch-jperm.mjs`);
  return found.cases;
};
const undo = (move) => (move.endsWith("2") ? move : move.endsWith("'") ? move.slice(0, -1) : `${move}'`);
// The case is held as the algorithm starts, so its top colour is whatever is up then: an algorithm that turns the
// whole cube (J Perm's Aa starts with x) starts with another colour up than the solved cube it ends in.
function before(alg) {
  const held = applyMoves(SOLVED, parseMoves(alg).reverse().map(undo));
  return frame(held, held[4]);
}
function lastLayer(c) {
  const framed = before(c.alg);
  if (slotPatterns(framed).some((p) => p !== null)) throw new Error(`"${c.name}" does not keep the first two layers`);
  return framed;
}

function table(label, entries, size) {
  const result = new Map();
  for (const [pattern, value] of entries) {
    if (result.has(pattern))
      throw new Error(`${label} ${value} has the same pattern as ${label} ${result.get(pattern)}`);
    result.set(pattern, value);
  }
  if (size !== undefined && result.size !== size)
    throw new Error(`${label}: ${result.size} patterns, expected ${size}`);
  return result;
}

const oll = table(
  "OLL",
  set("OLL").map((c) => [ollPattern(lastLayer(c)), Number(c.name)]),
  57,
);
const ollNumbers = [...oll.values()].sort((a, b) => a - b);
if (ollNumbers.some((n, i) => n !== i + 1)) throw new Error(`OLL numbers are not 1 to 57: ${ollNumbers.join(", ")}`);

const pll = table(
  "PLL",
  set("PLL").map((c) => [pllPattern(lastLayer(c)), c.name]),
  21,
);
if (pll.has(pllPattern(SOLVED))) throw new Error("a PLL algorithm leaves the cube solved");

const twoLookOll = set("2-Look OLL");
const eo = table(
  "EO",
  twoLookOll.filter((c) => c.name in EO_NAMES).map((c) => [eoPattern(lastLayer(c)), EO_NAMES[c.name]]),
  3,
);
for (const c of twoLookOll.filter((c) => !(c.name in EO_NAMES))) {
  const number = oll.get(ollPattern(lastLayer(c)));
  if (!(number >= 21 && number <= 27)) throw new Error(`2-look OLL "${c.name}" is OLL ${number}, not 21 to 27`);
  console.log(`2-look OLL ${c.name} = OCLL ${number}`);
}

const twoLookPll = set("2-Look PLL");
const cpll = table(
  "CPLL",
  twoLookPll.filter((c) => c.name in CPLL_NAMES).map((c) => [cpllPattern(lastLayer(c)), CPLL_NAMES[c.name]]),
  2,
);
for (const c of twoLookPll.filter((c) => !(c.name in CPLL_NAMES))) {
  const name = pll.get(pllPattern(lastLayer(c)));
  if (`PLL (${name})` !== c.name) throw new Error(`2-look PLL "${c.name}" reads as PLL ${name}`);
}

const f2l = table(
  "F2L",
  set("F2L").map((c) => {
    const open = slotPatterns(before(c.alg)).filter((p) => p !== null);
    if (open.length !== 1) throw new Error(`${c.name} leaves ${open.length} slots unsolved, expected 1`);
    return [open[0], Number(c.name.replace("F2L ", ""))];
  }),
  41,
);
const f2lNumbers = [...f2l.values()].sort((a, b) => a - b);
if (f2lNumbers.some((n, i) => n !== i + 1)) throw new Error(`F2L numbers are not 1 to 41: ${f2lNumbers.join(", ")}`);

const byValue = (map) => [...map].sort(([, a], [, b]) => (a < b ? -1 : a > b ? 1 : 0));
const record = (name, type, map) =>
  `export const ${name}: Readonly<Record<string, ${type}>> = {\n${byValue(map)
    .map(([pattern, value]) => `  ${JSON.stringify(pattern)}: ${JSON.stringify(value)},`)
    .join("\n")}\n};\n`;
const source = [
  record("OLL_CASES", "number", oll),
  record("PLL_CASES", "string", pll),
  record("EO_CASES", "string", eo),
  record("CPLL_CASES", "string", cpll),
  record("F2L_CASES", "number", f2l),
].join("\n");
const options = { ...(await prettier.resolveConfig(output)), filepath: output };
writeFileSync(output, await prettier.format(source, options));
console.log(
  `OLL ${oll.size}, PLL ${pll.size}, EO ${eo.size}, CPLL ${cpll.size}, F2L ${f2l.size} patterns, each unique`,
);
console.log(`Wrote ${output}`);
