import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, FACE_ORDER, parseMoves, PIECES, pieceName, recentre, type Face } from "../cube/moves";
import type { Shades } from "../cube/view";
import type { StepName } from "../tracking/steps";

const NO_SHADES: Shades = new Map();
const faceAt = (place: number) => FACE_ORDER[Math.floor(place / 9)]!;
const PLACED = PIECES.map((places) => ({ places, name: pieceName(places.map(faceAt).join("")) }));
const NAMES = PLACED.map(({ name }) => name);

const solvedPieces = (state: string) =>
  new Set(PLACED.filter(({ places }) => places.every((p) => state[p] === faceAt(p))).map(({ name }) => name));

function statesBetween(start: string, steps: readonly { moves: readonly string[] }[]): string[] | null {
  try {
    const states = [applyMoves(scrambleToFacelets(""), parseMoves(start))];
    for (const { moves } of steps) states.push(applyMoves(states.at(-1)!, parseMoves(moves.join(" "))));
    return states;
  } catch {
    return null;
  }
}

export function lookAhead(solve: {
  colour: Face | null;
  start: string;
  steps: readonly { name: StepName; moves: readonly string[] }[];
}): Shades[] {
  const { colour, steps } = solve;
  const states = colour === null ? null : statesBetween(solve.start, steps);
  if (colour === null || states === null) return steps.map(() => NO_SHADES);
  const solved = states.map((state) => solvedPieces(recentre(state)));
  const cross = NAMES.filter((name) => name.length === 2 && name.includes(colour));
  const pairs = NAMES.filter((name) => name.length === 3 && name.includes(colour)).map((corner) => [
    corner,
    corner.replace(colour, ""),
  ]);
  const pairsIn = (state: number) => pairs.filter((pair) => pair.every((name) => solved[state]!.has(name)));

  const works = steps.map(({ name }, i) => {
    if (name === "cross") return { on: cross, done: [] };
    if (!name.startsWith("pair")) return null;
    const done = pairsIn(i);
    const on = pairsIn(i + 1).filter((pair) => !done.includes(pair));
    return on.length === 0 ? null : { on: on.flat(), done: [...cross, ...done.flat()] };
  });

  return works.map((work, i) => {
    if (work === null) return NO_SHADES;
    const full = [...work.done, ...work.on];
    const rest = NAMES.filter((name) => !full.includes(name));
    const firstLayersDone = rest.every((name) => !name.includes(colour) && !pairs.flat().includes(name));
    const next = firstLayersDone ? rest : (works.slice(i + 1).find((later) => later !== null)?.on ?? []);
    return new Map(rest.map((name) => [name, next.includes(name) ? "next" : "hidden"]));
  });
}
