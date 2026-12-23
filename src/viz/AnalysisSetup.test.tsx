import { fireEvent, render, screen, within } from "@testing-library/react";
import { AnalysisSetup } from "./AnalysisSetup";
import { KIT_PARTS } from "../analysis/kit";

const parts = (kept: string[]) => KIT_PARTS.map((p) => ({ ...p, kept: kept.includes(p.part) }));

function setup(props: Partial<Parameters<typeof AnalysisSetup>[0]> = {}) {
  const handlers = {
    onPick: vi.fn<(part: string, file: File) => void>(),
    onTime: vi.fn<() => void>(),
    onClose: vi.fn<() => void>(),
  };
  render(
    <AnalysisSetup
      problem={null}
      parts={parts(["reader"])}
      timing={null}
      canTime={false}
      note={null}
      {...handlers}
      {...props}
    />,
  );
  return { dialog: screen.getByRole("dialog", { name: "Solve analysis" }), ...handlers };
}

describe("AnalysisSetup", () => {
  it("shows which of the four files are kept, and hands a picked file on", () => {
    const { dialog, onPick } = setup();
    expect(within(dialog).getByText("Reader model (.onnx)").closest("tr")).toHaveTextContent("kept");
    expect(within(dialog).getByText("Habits file (habits.json)").closest("tr")).toHaveTextContent("not chosen");
    const file = new File(["{}"], "habits.json", { type: "application/json" });
    fireEvent.change(within(dialog).getByLabelText("Choose Habits file (habits.json)"), { target: { files: [file] } });
    expect(onPick).toHaveBeenCalledWith("habits", file);
  });

  it("times the reader on request and shows the verdict, with the setting to change when it is slow", () => {
    const slow = "The reader read 8 frames in 260 ms; it cannot keep up. Set High performance.";
    const { dialog, onTime } = setup({ canTime: true, timing: { keepsUp: false, text: slow } });
    expect(within(dialog).getByText(slow)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Time the reader" }));
    expect(onTime).toHaveBeenCalled();
  });

  it("cannot time the reader before both models are kept", () => {
    const { dialog } = setup({ canTime: false });
    expect(within(dialog).getByRole("button", { name: "Time the reader" })).toBeDisabled();
  });

  it("says why this browser cannot analyse solves, and offers no files", () => {
    const { dialog } = setup({ problem: "this browser cannot reach a graphics card (no WebGPU)." });
    expect(dialog).toHaveTextContent("Solves can't be analysed here: this browser cannot reach a graphics card");
    expect(within(dialog).queryByLabelText(/^Choose/)).not.toBeInTheDocument();
  });
});
