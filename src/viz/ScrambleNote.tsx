import type { Slip } from "../tracking/follow";

export type ScrambleNoteState =
  | { kind: "wrong"; slip: Slip; total: number }
  | { kind: "short"; done: number; total: number }
  | { kind: "unchecked" }
  | { kind: "ignored" };

function whatHappened({ number, expected, did }: Slip): string {
  if (expected === null) return `Extra move after the scramble: ${did}.`;
  return did === null
    ? `Move ${number} (${expected}) was skipped.`
    : `Move ${number}: you did ${did}, not ${expected}.`;
}

function howToFix({ fix, next }: Slip, total: number): string {
  if (fix === null) return "Solve the cube and scramble it again.";
  const then = next < total ? `, then carry on from move ${next + 1}` : "";
  return fix.length === 0 ? `Carry on from move ${next + 1}.` : `To fix it: ${fix.join(" ")}${then}.`;
}

export function ScrambleNote({ note, canIgnore }: { note: ScrambleNoteState; canIgnore: boolean }) {
  if (note.kind === "unchecked")
    return (
      <div className="cm-scramble-note" role="status">
        Scramble not checked: the camera could not follow it.
      </div>
    );
  if (note.kind === "ignored")
    return (
      <div className="cm-scramble-note" role="status">
        Wrong scramble ignored: this solve will not be analysed.
      </div>
    );
  return (
    <div className="cm-scramble-note cm-scramble-wrong" role="alert">
      {note.kind === "wrong" ? (
        <>
          <b>{whatHappened(note.slip)}</b> {howToFix(note.slip, note.total)}
        </>
      ) : (
        <b>
          Only {note.done} of the {note.total} scramble moves were seen.
        </b>
      )}
      {canIgnore && " Press Enter to ignore."}
    </div>
  );
}
