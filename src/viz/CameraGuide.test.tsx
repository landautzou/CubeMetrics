import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { CameraGuide } from "./CameraGuide";
import type { CameraView } from "./CameraPanel";

type Props = Parameters<typeof CameraGuide>[0];

const ON: CameraView = {
  source: { kind: "camera" },
  state: { kind: "accepted", standard: 60, width: 1280, height: 720 },
};
const FAST = { keepsUp: true, text: "The reader keeps up." };
const stream = {} as MediaStream;

function guide(props: Partial<Props> = {}) {
  const handlers = {
    onCamera: vi.fn<() => void>(),
    onChoose: vi.fn<Props["onChoose"]>(),
    onCheck: vi.fn<() => void>(),
    onHands: vi.fn<() => void>(),
    onClose: vi.fn<() => void>(),
  };
  render(
    <CameraGuide
      problem={null}
      stream={stream}
      camera={ON}
      cameras={[]}
      cameraId="a"
      phone={null}
      canTime={true}
      timing={FAST}
      check={null}
      learned={false}
      note={null}
      {...handlers}
      {...props}
    />,
  );
  const dialog = screen.getByRole("dialog", { name: "Set up camera" });
  const now = () => within(dialog).getByRole("listitem", { current: "step" }).textContent;
  const button = (name: string) => within(dialog).queryByRole("button", { name });
  return { dialog, now, button, ...handlers };
}

describe("CameraGuide", () => {
  it("first asks for the camera, and says the picture stays on this computer", () => {
    const { dialog, now, button, onCamera } = guide({ stream: null, camera: null });
    expect(now()).toBe("1. Camera on");
    expect(dialog).toHaveTextContent("The picture never leaves this computer");
    expect(button("Check")).toBeNull();
    fireEvent.click(button("Turn camera on")!);
    expect(onCamera).toHaveBeenCalled();
  });

  const TWO = [
    { id: "a", name: "Webcam C920" },
    { id: "b", name: "Pixel 9" },
  ];
  const list = () => screen.queryByRole<HTMLSelectElement>("combobox", { name: "Camera" });

  it("lists the cameras with the one in use picked, and switches to another", () => {
    const { onChoose } = guide({ cameras: TWO });
    expect(list()).toHaveDisplayValue("Webcam C920");
    fireEvent.change(list()!, { target: { value: "b" } });
    expect(onChoose).toHaveBeenCalledWith(TWO[1]);
  });

  it("shows no list before the browser names the cameras, and none as picked while no camera is on", () => {
    guide();
    expect(list()).toBeNull();
    cleanup();
    guide({ cameras: TWO, cameraId: null, stream: null, camera: null });
    expect(list()).toHaveDisplayValue("Choose a camera");
  });

  it("keeps the camera while it is looking at the cube", () => {
    guide({ cameras: TWO, check: "looking" });
    expect(list()).toBeDisabled();
  });

  it("shows a code to scan for any phone, looks for the phone while it shows, and says when it is connected", () => {
    const onLooking = vi.fn<(looking: boolean) => void>();
    const pairing = { link: "https://site/phone.html#code", connected: false, onLooking };
    const { dialog, button } = guide({ phone: pairing });
    expect(onLooking).not.toHaveBeenCalled();
    fireEvent.click(button("Use your phone")!);
    expect(within(dialog).getByRole("img", { name: "Code to scan with your phone" })).toBeInTheDocument();
    expect(dialog).toHaveTextContent("same Wi-Fi");
    expect(button("iPhone")).toBeNull();
    expect(onLooking).toHaveBeenLastCalledWith(true);
    fireEvent.click(button("Use your phone")!);
    expect(onLooking).toHaveBeenLastCalledWith(false);
    cleanup();
    const connected = guide({ phone: { ...pairing, connected: true } });
    fireEvent.click(connected.button("Use your phone")!);
    expect(connected.dialog).toHaveTextContent("The phone is connected");
    expect(within(connected.dialog).queryByRole("img")).toBeNull();
  });

  it("without a server, tells how to use a phone: two ways for Android, and not yet for iPhone", () => {
    const { dialog, button } = guide();
    expect(button("iPhone")).toBeNull();
    fireEvent.click(button("Use your phone")!);
    fireEvent.click(button("iPhone")!);
    expect(dialog).toHaveTextContent("Not yet. Use a webcam for now.");
    fireEvent.click(button("Android")!);
    expect(dialog).not.toHaveTextContent("Not yet");
    expect(dialog).toHaveTextContent("Use as connected camera");
    expect(dialog).toHaveTextContent("choose Webcam");
  });

  it("asks for the webcam when an uploaded video is showing", () => {
    const { now, button } = guide({ stream: null, camera: { ...ON, source: { kind: "file", name: "a.mp4" } } });
    expect(now()).toBe("1. Camera on");
    expect(button("Turn camera on")).toBeInTheDocument();
  });

  it("says why a camera can't be used, and lets it be tried again", () => {
    const { dialog, button } = guide({
      stream: null,
      camera: { source: { kind: "camera" }, state: { kind: "rejected", title: "Camera blocked", text: "Allow it." } },
    });
    expect(dialog).toHaveTextContent("Camera blocked. Allow it.");
    expect(button("Try again")).toBeInTheDocument();
  });

  it("waits while the camera opens, with nothing to press", () => {
    const { dialog, button } = guide({
      stream: null,
      camera: { source: { kind: "camera" }, state: { kind: "opening" } },
    });
    expect(dialog).toHaveTextContent("Allow the camera if the browser asks");
    expect(button("Turn camera on")).toBeNull();
    expect(button("Try again")).toBeNull();
  });

  it("then says the cube reader is loading, and how big it is", () => {
    const { dialog, now, button } = guide({ canTime: false, timing: null });
    expect(now()).toBe("2. Cube reader");
    expect(dialog).toHaveTextContent("49 MB");
    expect(button("Check")).toBeNull();
  });

  it("then shows how to hold the cube, and checks it", () => {
    const { dialog, now, button, onCheck } = guide();
    expect(now()).toBe("3. Cube in view");
    expect(dialog).toHaveTextContent("white on top and green facing you");
    fireEvent.click(button("Check")!);
    expect(onCheck).toHaveBeenCalled();
  });

  it("can't be asked to check again while it is looking", () => {
    const { dialog, button } = guide({ check: "looking" });
    expect(dialog).toHaveTextContent("Keep still");
    expect(button("Check")).toBeDisabled();
  });

  it("lists only what to fix, and stays on the step", () => {
    const { dialog, now, button } = guide({
      check: [
        { good: true, text: "Each picture is 1280×720." },
        { good: false, text: "Move the camera closer." },
      ],
    });
    expect(now()).toBe("3. Cube in view");
    const fixes = within(within(dialog).getByRole("list", { name: "To fix" })).getAllByRole("listitem");
    expect(fixes.map((item) => item.textContent)).toEqual(["Move the camera closer."]);
    expect(button("Check again")).toBeEnabled();
  });

  it("ends by saying how to time the first solve", () => {
    const { dialog, onClose } = guide({ check: [{ good: true, text: "Fine." }], learned: true });
    expect(within(dialog).queryByRole("listitem", { current: "step" })).toBeNull();
    expect(dialog).toHaveTextContent("The camera is set up");
    expect(dialog).toHaveTextContent("Hold the spacebar until the time turns green");
    fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("does not make someone who set it up earlier do it again, but offers to", () => {
    const { dialog, button } = guide({ learned: true });
    expect(dialog).toHaveTextContent("The camera is set up");
    expect(button("Check again")).toBeEnabled();
  });

  it("warns when this computer is too slow, without stopping the setup", () => {
    const slow = { keepsUp: false, text: "It cannot keep up. Set this browser to High performance." };
    const { dialog, now } = guide({ timing: slow });
    expect(now()).toBe("3. Cube in view");
    expect(dialog).toHaveTextContent("Set this browser to High performance");
    cleanup();
    const fix = [{ good: false, text: "Move the camera closer." }];
    expect(guide({ timing: slow, check: fix }).dialog).not.toHaveTextContent("High performance");
    cleanup();
    expect(guide().dialog).not.toHaveTextContent("keeps up");
  });

  it("says so when this browser can't read the cube at all", () => {
    const { dialog, button } = guide({ problem: "it has no WebGPU.", stream: null, camera: null });
    expect(dialog).toHaveTextContent("it has no WebGPU.");
    expect(dialog).toHaveTextContent("The timer still works");
    expect(within(dialog).queryAllByRole("listitem")).toHaveLength(0);
    expect(button("Turn camera on")).toBeNull();
  });
});
