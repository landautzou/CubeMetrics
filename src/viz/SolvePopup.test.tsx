import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SolvePopup, type PopupReview, type PopupVideo } from "./SolvePopup";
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

const NO_VIDEO: PopupVideo = {
  size: null,
  canAttach: false,
  onAttach: () => {},
  onDownload: () => {},
  onDelete: () => {},
};

function open(review: PopupReview | null, video = NO_VIDEO) {
  render(
    <SolvePopup
      number={1}
      solve={{ ms: 9_000, penalty: "OK", scramble: "R U R' U'", date: 1_797_484_800 }}
      video={video}
      review={review}
      format={DEFAULT_FORMAT}
      onPenalty={() => {}}
      onComment={() => {}}
      onScramble={() => {}}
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

describe("solve window video", () => {
  const saved = (onDownload: () => void): PopupVideo => ({ ...NO_VIDEO, size: "13.2 kB", onDownload });
  const fields = () => within(screen.getByRole("table"));

  it("offers the download under the video once the video shows, keeping the size and Delete in the fields", () => {
    const onDownload = vi.fn<() => void>();
    open({ ...review(record), video: "blob:solve" }, saved(onDownload));
    expect(fields().queryByRole("button", { name: "Download" })).toBeNull();
    expect(fields().getByLabelText("Video")).toHaveTextContent("13.2 kB");
    expect(fields().getByRole("button", { name: "Delete video" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download video" }));
    expect(onDownload).toHaveBeenCalledOnce();
  });

  it("keeps the download in the fields while the video is not shown", () => {
    const onDownload = vi.fn<() => void>();
    open(review(record), saved(onDownload));
    fireEvent.click(fields().getByRole("button", { name: "Download" }));
    expect(onDownload).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Download video" })).toBeNull();
  });
});
