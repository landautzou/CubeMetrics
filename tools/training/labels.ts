import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { scrambleToFacelets } from "../../src/cube/cube";
import { applyMoves, parseMoves, recentre } from "../../src/cube/moves";
import { frameLabels } from "../../src/tracking/labels";
import { firstTurn, nameErrors, nameMoves, type Camera } from "../../src/tracking/naming";
import { unpackClip, type RecordedClip } from "../../src/tracking/readings";
import { findTurns, reconstructSolve, turnErrors } from "../../src/tracking/reconstruct";
import type { FaceTurn } from "../../src/tracking/search";
import { turnsByCentre } from "../../src/tracking/simulate";

const ALGORITHMS = "clips/algorithms/jperm.json";
const CAMERA_FILE = "clips/readings/camera-60.json";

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
  writeFileSync(path, JSON.stringify({ name: clip.name, video: basename(video), start, turns: result.turns, labels }));
  console.log(`${clip.name}: ${labels.length} of ${clip.readings.length} frames labelled, written to ${path}`);
}

function knownTurns(clip: RecordedClip): FaceTurn[] {
  if (clip.moves.length > 0) return turnsByCentre(clip.scramble, [...clip.startHold, ...clip.moves]);
  const labels = JSON.parse(readFileSync(`clips/training/${clip.name}.labels.json`, "utf8")) as { turns: FaceTurn[] };
  return labels.turns;
}

function check(readingsPath: string) {
  const clip = load(readingsPath);
  const truth = knownTurns(clip);
  const found = findTurns(clip.readings, clip.scramble, { expectSolved: clip.endsSolved });
  const open = findTurns(clip.readings, clip.scramble, { expectSolved: false, floor: 0, stretchFloor: 0 });
  console.log(
    JSON.stringify({
      name: clip.name,
      outcome: found.outcome.kind,
      fit: found.fit,
      errors: turnErrors(found.turns, truth),
      openErrors: turnErrors(open.turns, truth),
      total: turnErrors([], truth),
    }),
  );
}

function cameraFrom(cameraPath: string | undefined): Camera | undefined {
  const cameraFile = cameraPath ?? (existsSync(CAMERA_FILE) ? CAMERA_FILE : undefined);
  return cameraFile ? (JSON.parse(readFileSync(cameraFile, "utf8")) as Camera) : undefined;
}

function usesBeside(readingsPath: string): Set<string> | undefined {
  const dir = dirname(resolve(readingsPath));
  const keys = readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => JSON.parse(readFileSync(join(dir, file), "utf8")) as { moves?: unknown })
    .flatMap((raw) => (typeof raw.moves === "string" && raw.moves.trim() ? [parseMoves(raw.moves)] : []));
  return keys.length > 0 ? new Set(keys.flat().map((move) => move[0]!)) : undefined;
}

function edited(out: string, name: string): boolean {
  const txt = resolve(out, `${name}.txt`);
  const json = resolve(out, `${name}.names.json`);
  if (!existsSync(txt) || !existsSync(json)) return false;
  const listed = (JSON.parse(readFileSync(json, "utf8")) as { moves: { move: string }[] }).moves.map((m) => m.move);
  return readFileSync(txt, "utf8").trim().split(/\s+/).join(" ") !== listed.join(" ");
}

function names(readingsPath: string, cameraPath: string | undefined, out: string) {
  const clip = load(readingsPath);
  const camera = cameraFrom(cameraPath);
  const uses = usesBeside(readingsPath);
  const result = reconstructSolve(clip.readings, clip.scramble, {
    expectSolved: clip.endsSolved,
    startHold: clip.startHold,
    algorithms: algorithms(),
    ...(camera ? { camera } : {}),
    ...(uses ? { uses } : {}),
  });
  const shown = result.moves.slice(firstTurn(result.moves.map((m) => m.move)));
  mkdirSync(resolve(out), { recursive: true });
  const kept = edited(out, clip.name);
  if (!kept) {
    writeFileSync(
      resolve(out, `${clip.name}.names.json`),
      JSON.stringify({ name: clip.name, outcome: result.outcome.kind, fit: result.fit, moves: shown }),
    );
    writeFileSync(resolve(out, `${clip.name}.txt`), `${shown.map((m) => m.move).join(" ")}\n`);
  }
  const key = clip.moves.slice(firstTurn(clip.moves));
  const keyed = key.length > 0;
  console.log(
    JSON.stringify({
      name: clip.name,
      outcome: result.outcome.kind,
      moves: shown.length,
      keptCorrection: kept,
      unsure: shown.filter((m) => !m.sure).length,
      edits: keyed
        ? nameErrors(
            shown.map((m) => m.move),
            key,
          )
        : null,
      keyMoves: keyed ? key.length : null,
    }),
  );
}

function key(readingsPath: string, correctedPath: string, cameraPath: string | undefined) {
  const raw = JSON.parse(readFileSync(readingsPath, "utf8")) as Record<string, unknown>;
  const clip = unpackClip(raw);
  const camera = cameraFrom(cameraPath);
  const found = findTurns(clip.readings, clip.scramble, { expectSolved: clip.endsSolved });
  const named = nameMoves(found.turns, clip.readings, {
    startHold: clip.startHold,
    ...(camera ? { camera } : {}),
  }).map((m) => m.move);
  const corrected = parseMoves(readFileSync(correctedPath, "utf8"));
  const moves = [...named.slice(0, firstTurn(named)), ...corrected];
  const start = applyMoves(scrambleToFacelets(clip.scramble), clip.startHold);
  const solves = recentre(applyMoves(start, moves)) === recentre(scrambleToFacelets(""));
  writeFileSync(readingsPath, JSON.stringify({ ...raw, moves: moves.join(" ") }));
  const truth = turnsByCentre(clip.scramble, [...clip.startHold, ...moves]);
  console.log(
    JSON.stringify({ name: clip.name, moves: corrected.length, solves, turnErrors: turnErrors(found.turns, truth) }),
  );
}

const [command, ...rest] = process.argv.slice(2);
if (command === "label" && rest.length >= 3 && Number.isFinite(Number(rest[2]))) {
  label(rest[0]!, rest[1]!, Number(rest[2]), rest[3]);
} else if (command === "check" && rest.length === 1) check(rest[0]!);
else if (command === "names" && rest.length >= 1) {
  const option = (flag: string) => {
    const i = rest.indexOf(flag);
    return i > 0 ? rest[i + 1] : undefined;
  };
  names(rest[0]!, option("--camera"), option("--out") ?? "clips/review");
} else if (command === "key" && rest.length >= 2) {
  const i = rest.indexOf("--camera");
  key(rest[0]!, rest[1]!, i > 0 ? rest[i + 1] : undefined);
} else {
  console.error("usage: labels.mjs label <readings.json> <video.mp4> <start seconds> [out.json]");
  console.error("       labels.mjs check <readings.json>");
  console.error("       labels.mjs names <readings.json> [--camera <camera.json>] [--out <dir>]");
  console.error("       labels.mjs key <readings.json> <corrected.txt> [--camera <camera.json>]");
  process.exit(2);
}
