import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SolvePopup, type PopupReview } from "./SolvePopup";
import { DEFAULT_FORMAT } from "../stats/format";
import type { AnalysisRecord } from "../storage/solveStore";

const record: AnalysisRecord = {
  id: 1,
  solveStart: 1_000,
  inspectionStart: null,
  ms: 9_000,
  penalty: "OK",
  videoStart: null,
  outcome: "full",
  colour: "D",
  hold: ["x2"],
  reason: null,
  read: null,
  moves: [
    { move: "R", at: 100 },
    { move: "U'", at: 300 },
    { move: "y", at: 500 },
    { move: "M2", at: 700 },
  ],
  steps: [],
};

function open(review: PopupReview | null) {
  render(
    <SolvePopup
      number={1}
      solve={{ ms: 9_000, penalty: "OK", scramble: "R U R' U'", date: 1_797_484_800 }}
      video={{ size: null, canAttach: false, onAttach: () => {}, onDownload: () => {}, onDelete: () => {} }}
      review={review}
      format={DEFAULT_FORMAT}
      onPenalty={() => {}}
      onComment={() => {}}
      onDelete={() => {}}
      onCopy={() => {}}
      onOpenUrl={() => {}}
      onOneSolve={() => {}}
      onRetry={() => {}}
      onClose={() => {}}
    />,
  );
}

const review = (current: AnalysisRecord | null): PopupReview => ({
  record: current,
  history: current ? [current] : [],
  video: null,
  algorithms: null,
  showCube: () => ({ jump: () => {}, turn: () => {}, play: () => {}, stop: () => {} }),
});

describe("solve window size", () => {
  const failed: AnalysisRecord = {
    ...record,
    outcome: "failed",
    reason: "The turns could not be worked out from what the camera saw.",
    moves: [],
  };

  it("is compact when the turns could not be worked out, with or without a video", () => {
    open(review(failed));
    expect(screen.getByRole("dialog")).toHaveClass("cm-dialog-compact");
    expect(screen.getByRole("dialog")).not.toHaveClass("cm-dialog-review");
    cleanup();
    open({ ...review(failed), video: "blob:solve" });
    expect(screen.getByRole("dialog")).toHaveClass("cm-dialog-compact");
  });

  it("is full size when there are turns to show", () => {
    open(review(record));
    expect(screen.getByRole("dialog")).toHaveClass("cm-dialog-review");
    expect(screen.getByRole("dialog")).not.toHaveClass("cm-dialog-compact");
  });
});

describe("solve window fields", () => {
  it("lists the whole reconstruction under the scramble, held as at the start", () => {
    open(review(record));
    expect(screen.getByRole("textbox", { name: "Reconstruction" })).toHaveValue("x2 R U' y M2");
  });

  it("has no reconstruction for a solve with no moves read", () => {
    open(review(null));
    expect(screen.queryByRole("textbox", { name: "Reconstruction" })).toBeNull();
  });

  it.each(["Scramble", "Reconstruction", "Date"])("selects all of the %s box when it is clicked", (name) => {
    open(review(record));
    const box = screen.getByRole<HTMLInputElement>("textbox", { name });
    fireEvent.click(box);
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, box.value.length]);
    expect(box.value.length).toBeGreaterThan(0);
  });
});
