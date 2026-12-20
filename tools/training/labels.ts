import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { frameLabels } from "../../src/tracking/labels";
import { unpackClip } from "../../src/tracking/readings";
import { findTurns, reconstructSolve, turnErrors } from "../../src/tracking/reconstruct";
import { turnsByCentre } from "../../src/tracking/simulate";

const ALGORITHMS = "clips/algorithms/jperm.json";

function algorithms(): string[] {
  if (!existsSync(ALGORITHMS)) return [];
  const list = JSON.parse(readFileSync(ALGORITHMS, "utf8")) as { sets: { cases: { alg: string }[] }[] };
  return list.sets.flatMap((set) => set.cases.map((c) => c.alg));
}

function load(path: string) {
  return unpackClip(JSON.parse(readFileSync(path, "utf8")));
}

function label(readingsPath: string, video: string, start: number, out?: string) {
  const clip = load(readingsPath);
  const result = reconstructSolve(clip.readings, clip.scramble, {
    expectSolved: clip.endsSolved,
    startHold: clip.startHold,
    algorithms: algorithms(),
  });
  const labels = frameLabels(clip, result);
  if (labels === null) {
    console.error(`${clip.name}: the reconstruction is ${result.outcome.kind}, so no frame is labelled`);
    process.exit(1);
  }
  const path = resolve(out ?? `clips/training/${clip.name}.labels.json`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ name: clip.name, video: basename(video), start, labels }));
  console.log(`${clip.name}: ${labels.length} of ${clip.readings.length} frames labelled, written to ${path}`);
}

function check(readingsPath: string) {
  const clip = load(readingsPath);
  const truth = turnsByCentre(clip.scramble, [...clip.startHold, ...clip.moves]);
  const found = findTurns(clip.readings, clip.scramble, { expectSolved: clip.endsSolved });
  const errors = turnErrors(found.turns, truth);
  console.log(JSON.stringify({ name: clip.name, outcome: found.outcome.kind, errors, total: turnErrors([], truth) }));
}

const [command, ...rest] = process.argv.slice(2);
if (command === "label" && rest.length >= 3 && Number.isFinite(Number(rest[2]))) {
  label(rest[0]!, rest[1]!, Number(rest[2]), rest[3]);
} else if (command === "check" && rest.length === 1) check(rest[0]!);
else {
  console.error("usage: labels.mjs label <readings.json> <video.mp4> <start seconds> [out.json]");
  console.error("       labels.mjs check <readings.json>");
  process.exit(2);
}
