import { fireEvent, render, screen, within } from "@testing-library/react";
import { SolvePopup, type PopupReview, type PopupVideo } from "./SolvePopup";
import { DEFAULT_FORMAT } from "../stats/format";
import type { Penalty } from "../stats/stats";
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
  steps: [
    { name: "cross", start: 0, first: 100, end: 300, case: null, whole: null },
    { name: "pair 1", start: 300, first: 500, end: 700, case: null, whole: null },
  ],
};
const failed: AnalysisRecord = {
  ...record,
  outcome: "failed",
  reason: "The turns could not be worked out from what the camera saw.",
  moves: [],
  steps: [],
};

const NO_VIDEO: PopupVideo = {
  size: null,
  canAttach: false,
  onAttach: () => {},
  onDownload: () => {},
  onDelete: () => {},
};
const saved = (more: Partial<PopupVideo> = {}): PopupVideo => ({ ...NO_VIDEO, size: "13.2 kB", ...more });

const review = (current: AnalysisRecord | null, video: string | null = null): PopupReview => ({
  record: current,
  history: current ? [current] : [],
  video,
  algorithms: null,
  movesFor: () => null,
  showReplay: () => ({ load: () => {}, shade: () => {}, at: () => {}, turnBack: () => {}, stop: () => {} }),
  tps: 5,
  onTps: () => {},
});

function open(
  current: PopupReview | null,
  more: { video?: PopupVideo; penalty?: Penalty; opensOn?: number } & Partial<
    Pick<Parameters<typeof SolvePopup>[0], "onPenalty" | "onClose" | "onCopy" | "onDelete" | "onRetry">
  > = {},
) {
  const { penalty = "OK", video = NO_VIDEO, opensOn, ...on } = more;
  return render(
    <SolvePopup
      number={1}
      solve={{ ms: 9_000, penalty, scramble: "R U R' U'", date: 1_797_484_800 }}
      video={video}
      review={current}
      format={DEFAULT_FORMAT}
      sessions={["Main"]}
      onSession={() => {}}
      {...(opensOn === undefined ? {} : { opensOn })}
      onPenalty={() => {}}
      onComment={() => {}}
      onScramble={() => {}}
      onDelete={() => {}}
      onCopy={() => {}}
      onOpenUrl={() => {}}
      onRetry={() => {}}
      onClose={() => {}}
      {...on}
    />,
  );
}

const tab = (name: string) => screen.getByRole("tab", { name });
const button = (name: string) => screen.getByRole("button", { name });
const openFields: typeof open = (...asked) => {
  const opened = open(...asked);
  fireEvent.click(tab("Solve"));
  return opened;
};

describe("solve window pages", () => {
  it("opens on the analysis, its first tab, and shows the time and the fields on the second", () => {
    open(review(record));
    expect(screen.getAllByRole("tab").map((each) => each.textContent)).toEqual(["Analysis", "Solve"]);
    expect(tab("Analysis")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("region", { name: "Picked step" })).toBeInTheDocument();
    expect(screen.queryByTestId("popup-time")).toBeNull();
    fireEvent.click(tab("Solve"));
    expect(screen.getByTestId("popup-time")).toHaveTextContent("9.00");
    expect(screen.queryByRole("region", { name: "Picked step" })).toBeNull();
  });

  it("opens on the analysis of the step it was asked for", () => {
    open(review(record), { opensOn: 1 });
    expect(tab("Analysis")).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getByRole("region", { name: "Picked step" })).getByRole("heading")).toHaveTextContent(
      "Pair 1",
    );
  });

  it("offers no analysis page for a solve that has none", () => {
    open(review(null));
    expect(tab("Analysis")).toBeDisabled();
    expect(tab("Solve")).toHaveAttribute("aria-selected", "true");
  });

  it("says on the analysis page why a solve could not be analysed, and shows its video there", () => {
    const { container } = open(review(failed, "blob:solve"), { video: saved() });
    fireEvent.click(tab("Analysis"));
    expect(screen.getByRole("status", { name: "Not analysed" })).toHaveTextContent("could not be worked out");
    expect(container.querySelector("video")).toHaveAttribute("src", "blob:solve");
  });
});

describe("the buttons along the bottom", () => {
  it.each([
    ["OK", "+2", "+2"],
    ["OK", "DNF", "DNF"],
    ["+2", "+2", "OK"],
    ["DNF", "DNF", "OK"],
    ["DNF", "+2", "+2"],
  ] as const)("turns a solve marked %s into %s's %s when clicked", (penalty, clicked, becomes) => {
    const onPenalty = vi.fn<(penalty: Penalty) => void>();
    open(review(null), { penalty, onPenalty });
    expect(button("+2")).toHaveAttribute("aria-pressed", String(penalty === "+2"));
    expect(button("DNF")).toHaveAttribute("aria-pressed", String(penalty === "DNF"));
    fireEvent.click(button(clicked));
    expect(onPenalty).toHaveBeenCalledWith(becomes);
  });

  it("closes with OK, and keeps the solved time beside DNF", () => {
    const onClose = vi.fn<() => void>();
    open(review(null), { penalty: "DNF", onClose });
    expect(screen.getByTestId("popup-time")).toHaveTextContent("DNF9.00");
    fireEvent.click(button("OK"));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("solve window fields", () => {
  it("lists the whole reconstruction under the scramble, held as at the start", () => {
    openFields(review(record));
    expect(screen.getByRole("textbox", { name: "Reconstruction" })).toHaveValue("x2 R U' y M2");
  });

  it("has no reconstruction for a solve with no moves read", () => {
    open(review(null));
    expect(screen.queryByRole("textbox", { name: "Reconstruction" })).toBeNull();
  });

  it.each(["Scramble", "Reconstruction"])("selects all of the %s box when it is clicked", (name) => {
    openFields(review(record));
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name });
    fireEvent.click(box);
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, box.value.length]);
    expect(box.value.length).toBeGreaterThan(0);
  });
});

describe("solve window video", () => {
  it("shows the video on the analysis page, and hides it again from there", () => {
    const { container } = openFields(review(record, "blob:solve"), { video: saved() });
    expect(screen.getByText("Video (13.2 kB)")).toBeInTheDocument();
    fireEvent.click(button("Show"));
    expect(tab("Analysis")).toHaveAttribute("aria-selected", "true");
    expect(container.querySelector("video")).toHaveAttribute("src", "blob:solve");
    fireEvent.click(button("Hide video"));
    expect(container.querySelector("video")).toBeNull();
  });

  it("downloads and deletes the video, and cannot show one that has not loaded", () => {
    const [onDownload, onDelete] = [vi.fn<() => void>(), vi.fn<() => void>()];
    openFields(review(record), { video: saved({ onDownload, onDelete }) });
    expect(button("Show")).toBeDisabled();
    fireEvent.click(button("Download"));
    expect(onDownload).toHaveBeenCalledOnce();
    fireEvent.click(button("Delete video"));
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it("offers to attach a video to a solve without one", () => {
    const onAttach = vi.fn<(file: File) => void>();
    const { container } = open(review(null), { video: { ...NO_VIDEO, canAttach: true, onAttach } });
    const file = new File(["abc"], "solve.webm", { type: "video/webm" });
    expect(button("Attach video")).toBeInTheDocument();
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    expect(onAttach).toHaveBeenCalledWith(file);
  });
});
