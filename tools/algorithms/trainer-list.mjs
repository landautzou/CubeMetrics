// Writes src/training/algorithms.ts, the moves the trainer shows, from the J Perm list (see fetch-jperm.mjs).
// Only the moves and the case names are taken: OLL and PLL from jperm.net, F2L from speedcubedb.com.
//
// Run by hand from the repository root: node tools/algorithms/trainer-list.mjs [jperm.json]
import { readFileSync, writeFileSync } from "node:fs";

const { sets } = JSON.parse(readFileSync(process.argv[2] ?? "clips/algorithms/jperm.json", "utf8"));
const listOf = (wanted) => {
  const { cases } = sets.find((set) => set.name === wanted);
  return cases
    .map(({ name, alg }) => [name.replace(/^F2L /, ""), alg])
    .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
    .map(([name, alg]) => `    ["${name}", "${alg}"],`)
    .join("\n");
};
const lists = ["PLL", "OLL", "F2L"].map((set) => `  ${set}: [\n${listOf(set)}\n  ],`).join("\n");
writeFileSync(
  "src/training/algorithms.ts",
  `export type CaseSet = "PLL" | "OLL" | "F2L";\n\nexport const ALGORITHMS: Record<CaseSet, readonly (readonly [name: string, moves: string])[]> = {\n${lists}\n};\n`,
);
