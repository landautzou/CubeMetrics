import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AnalysisSetup } from "./AnalysisSetup";
import { KIT_PARTS } from "../analysis/kit";

const parts = (kept: string[], site: string[] = []) =>
  KIT_PARTS.map((p) => ({
    ...p,
    from: kept.includes(p.part) ? ("kept" as const) : site.includes(p.part) ? ("site" as const) : null,
  }));

function setup(props: Partial<Parameters<typeof AnalysisSetup>[0]> = {}) {
  const handlers = {
    onPick: vi.fn<(part: string, file: File) => void>(),
    onTime: vi.fn<() => void>(),
    onCheck: vi.fn<() => void>(),
    onClose: vi.fn<() => void>(),
  };
  render(
    <AnalysisSetup
      problem={null}
      parts={parts(["reader"])}
      folder={null}
      timing={null}
      canTime={false}
      check={null}
      canCheck={true}
      note={null}
      {...handlers}
      {...props}
    />,
  );
  return { dialog: screen.getByRole("dialog", { name: "Solve analysis" }), ...handlers };
}

describe("AnalysisSetup", () => {
  it("says how to hold the cube for the camera check, and starts it", () => {
    const { dialog, onCheck } = setup();
    expect(dialog).toHaveTextContent("Hold the cube white on top, green facing you");
    fireEvent.click(within(dialog).getByRole("button", { name: "Check camera" }));
    expect(onCheck).toHaveBeenCalled();
  });

  it("lists what the camera check found, marking each line to fix", () => {
    const { dialog } = setup({
      check: [
        { good: true, text: "The camera gives 60 frames a second." },
        { good: false, text: "The cube fills 8% of the picture's width. Move the camera closer." },
      ],
    });
    const found = within(dialog).getByRole("list", { name: "Camera check" });
    expect(
      within(found)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "OK: The camera gives 60 frames a second.",
      "Fix: The cube fills 8% of the picture's width. Move the camera closer.",
    ]);
  });

  it("asks for the camera before it can be checked, and says when it is looking", () => {
    expect(within(setup({ canCheck: false }).dialog).getByRole("button", { name: "Check camera" })).toBeDisabled();
    cleanup();
    const { dialog } = setup({ check: "looking" });
    expect(dialog).toHaveTextContent("Looking for 2 seconds");
    expect(within(dialog).getByRole("button", { name: "Check camera" })).toBeDisabled();
  });

  it("shows which of the four files are kept, and hands a picked file on", () => {
    const { dialog, onPick } = setup();
    expect(within(dialog).getByText("Reader model (.onnx)").closest("tr")).toHaveTextContent("kept");
    expect(within(dialog).getByText("Habits file (habits.json)").closest("tr")).toHaveTextContent("not chosen");
    const file = new File(["{}"], "habits.json", { type: "application/json" });
    fireEvent.change(within(dialog).getByLabelText("Choose Habits file (habits.json)"), { target: { files: [file] } });
    expect(onPick).toHaveBeenCalledWith("habits", file);
  });

  it("says which files come with this site, and that the J Perm list is optional", () => {
    const { dialog } = setup({ parts: parts(["habits"], ["reader", "detector"]) });
    expect(within(dialog).getByText("Reader model (.onnx)").closest("tr")).toHaveTextContent("from this site");
    expect(within(dialog).getByText("Habits file (habits.json)").closest("tr")).toHaveTextContent("kept");
    expect(
      within(dialog)
        .getByText(/J Perm list/)
        .closest("tr"),
    ).toHaveTextContent("optional");
    expect(dialog).toHaveTextContent("pick your own only to replace them");
  });

  it("says which files came from the setup folder, and where that folder is", () => {
    const { dialog } = setup({
      parts: KIT_PARTS.map((p) => ({ ...p, from: "folder" as const })),
      folder: { path: "C:/files", found: true },
    });
    for (const { label } of KIT_PARTS)
      expect(within(dialog).getByText(label).closest("tr")).toHaveTextContent("from the setup folder");
    expect(dialog).toHaveTextContent("Setup folder: C:/files");
    expect(dialog).not.toHaveTextContent("not found");
  });

  it("says when the setup folder is missing", () => {
    const { dialog } = setup({ folder: { path: "C:/files", found: false } });
    expect(dialog).toHaveTextContent("Setup folder not found: C:/files");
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
