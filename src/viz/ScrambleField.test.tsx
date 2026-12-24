import { fireEvent, render, screen } from "@testing-library/react";
import type { AnalysisRecord } from "../storage/solveStore";
import { ScrambleField } from "./ScrambleField";

const seen: AnalysisRecord = {
  id: 1,
  solveStart: 0,
  inspectionStart: null,
  ms: 1000,
  penalty: "OK",
  videoStart: null,
  outcome: "full",
  reason: null,
  read: null,
  colour: null,
  hold: [],
  moves: [
    { move: "U'", at: 200 },
    { move: "R'", at: 600 },
  ],
  steps: [],
  ending: "solved",
};

function show(props: Partial<Parameters<typeof ScrambleField>[0]> = {}) {
  const onChange = vi.fn<(scramble: string) => void>();
  render(<ScrambleField scramble="R" first={undefined} wrong={false} record={seen} onChange={onChange} {...props} />);
  const box = screen.getByRole("textbox", { name: "Scramble" });
  const type = (value: string) => fireEvent.change(box, { target: { value } });
  return { onChange, box, type };
}

describe("ScrambleField", () => {
  it("offers to save only once the scramble is changed, and saves it tidied", () => {
    const { onChange, type } = show();
    expect(screen.queryByRole("button")).toBeNull();
    type("R  U");
    fireEvent.click(screen.getByRole("button", { name: "Save scramble" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("R U");
  });

  it("saves on Enter", () => {
    const { onChange, box, type } = show();
    type("R U");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChange).toHaveBeenCalledExactlyOnceWith("R U");
  });

  it("refuses an invalid scramble and says why", () => {
    const { onChange, type } = show();
    type("R Q");
    fireEvent.click(screen.getByRole("button", { name: "Save scramble" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent('"Q" is not a move.');
  });

  it("puts the scramble back on Cancel", () => {
    const { onChange, box, type } = show();
    type("R Q");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(box).toHaveValue("R");
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    ["R U", seen, "Matches the video: solved."],
    ["R U2", seen, "Analysis failed: this scramble doesn't match the video."],
    ["R", { ...seen, ending: "+2" as const }, "Matches the video: +2."],
    ["R", { ...seen, ending: "DNF" as const }, "Matches the video: DNF."],
    ["R U", { ...seen, ending: "unsure" as const }, "Can't be compared: the camera was not sure how this solve ended."],
    [
      "R U",
      { ...seen, start: "R", gaps: [{ from: 0, to: 100 }] },
      "Can't be compared: the camera did not see the start of this solve.",
    ],
    ["R U", null, "Can't be compared: the camera did not follow this solve to its end."],
  ])("says how the edit %s compares with the video", (scramble, record, text) => {
    show({ scramble, first: "R", record, wrong: true });
    expect(screen.getByRole("status")).toHaveTextContent(text);
    expect(screen.queryByText("Wrong scramble")).toBeNull();
  });

  it("puts the first scramble back", () => {
    const { onChange } = show({ scramble: "R U", first: "R" });
    fireEvent.click(screen.getByRole("button", { name: "Put back the first scramble" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("R");
  });

  it("says a scramble was wrong, unless the analysis already explains where the solve started", () => {
    show({ wrong: true });
    expect(screen.getByText("Wrong scramble")).toBeInTheDocument();
  });

  it("leaves the explaining to the analysis when the start was worked back", () => {
    show({ wrong: true, record: { ...seen, start: "R U" } });
    expect(screen.queryByText("Wrong scramble")).toBeNull();
  });
});
