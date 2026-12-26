import type { Move } from "../cube/moves";
import type { Slip } from "../tracking/follow";

export type ScrambleNoteState =
  | { kind: "wrong"; slip: Slip; total: number }
  | { kind: "lost" }
  | { kind: "short"; done: number; total: number }
  | { kind: "unchecked" };

function whatHappened({ number, expected, did }: Slip): string {
  if (expected === null) return `Extra move ${did}.`;
  return did === null ? `Move ${number} (${expected}) was skipped.` : `Move ${number} was ${did}, not ${expected}.`;
}

function howToFix({ fix, next }: Slip, total: number): string {
  if (fix.length === 0) return `Go on from move ${next + 1}.`;
  const then = next < total ? `, then go on from move ${next + 1}` : "";
  return `To fix: ${fix.join(" ")}${then}`;
}

function textOf(note: ScrambleNoteState): string {
  if (note.kind === "wrong") return `${whatHappened(note.slip)} ${howToFix(note.slip, note.total)}`;
  if (note.kind === "lost")
    return "Wrong scramble, and the camera cannot tell how to fix it. Solve the cube and scramble it again.";
  if (note.kind === "short") return `Saw ${note.done} of ${note.total} moves`;
  return "Scramble not checked";
}

export function renamed(note: ScrambleNoteState, rename: (moves: string) => string): ScrambleNoteState {
  if (note.kind !== "wrong") return note;
  const one = (move: Move | null) => move && (rename(move) as Move);
  const { expected, did, fix } = note.slip;
  return { ...note, slip: { ...note.slip, expected: one(expected), did: one(did), fix: fix.map((m) => one(m)!) } };
}

export function ScrambleNote({ note }: { note: ScrambleNoteState }) {
  const quiet = note.kind === "unchecked";
  return (
    <div className="cm-scramble-note" data-quiet={quiet || undefined} role={quiet ? "status" : "alert"}>
      {textOf(note)}
    </div>
  );
}
