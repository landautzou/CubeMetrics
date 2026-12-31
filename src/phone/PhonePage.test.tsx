import { act, fireEvent, render, screen } from "@testing-library/react";
import { PhonePage, type PhoneDeps } from "./PhonePage";

const CODE = "abcdefghijklmnopqrstuv";

function fakeStream() {
  const track = Object.assign(new EventTarget(), { stop: vi.fn<() => void>() }) as unknown as MediaStreamTrack;
  return { track, stream: { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream };
}

function phone(overrides: Partial<PhoneDeps> = {}) {
  const end = { use: vi.fn<(track: MediaStreamTrack) => void>(), stop: vi.fn<() => void>() };
  const send = vi.fn<NonNullable<PhoneDeps["send"]>>(() => end);
  const openCamera = vi.fn<PhoneDeps["openCamera"]>(async () => fakeStream().stream);
  const letSleep = vi.fn<() => void>();
  render(<PhonePage deps={{ code: CODE, send, openCamera, stayAwake: () => letSleep, ...overrides }} />);
  const tap = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
  return { end, send, openCamera, letSleep, tap };
}

describe("the phone's page", () => {
  it("says how to get a code when it was opened without one", () => {
    phone({ code: null });
    expect(screen.getByText(/scan the code there/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("starts the back camera and says when the computer has the picture", async () => {
    const { send, openCamera, tap } = phone();
    await tap("Start camera");
    expect(openCamera).toHaveBeenCalledWith("environment");
    expect(screen.getByRole("status")).toHaveTextContent("Looking for your computer");
    expect(send.mock.lastCall![0].code).toBe(CODE);
    act(() => send.mock.lastCall![0].told("sending"));
    expect(screen.getByRole("status")).toHaveTextContent("Your computer has the picture");
  });

  it("swaps to the front camera on the same connection", async () => {
    const { send, end, openCamera, tap } = phone();
    await tap("Start camera");
    await tap("Use the front camera");
    expect(openCamera).toHaveBeenLastCalledWith("user");
    expect(send).toHaveBeenCalledTimes(1);
    expect(end.use).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Use the back camera" })).toBeInTheDocument();
  });

  it("stops the camera and the connection, and lets the screen sleep", async () => {
    const { track, stream } = fakeStream();
    const { end, letSleep, tap } = phone({ openCamera: async () => stream });
    await tap("Start camera");
    await tap("Stop");
    expect(track.stop).toHaveBeenCalled();
    expect(end.stop).toHaveBeenCalled();
    expect(letSleep).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Start camera" })).toBeInTheDocument();
  });

  it("says what to do when the camera is refused, or stops by itself", async () => {
    const { track, stream } = fakeStream();
    const answers = [Promise.reject(new DOMException("no", "NotAllowedError")), Promise.resolve(stream)];
    const { tap } = phone({ openCamera: () => answers.shift()! });
    await tap("Start camera");
    expect(screen.getByRole("alert")).toHaveTextContent("The camera is not allowed");
    await tap("Start camera");
    expect(screen.queryByRole("alert")).toBeNull();
    act(() => void track.dispatchEvent(new Event("ended")));
    expect(screen.getByRole("alert")).toHaveTextContent("The camera stopped");
  });

  it("suggests the same Wi-Fi when the computer is not found for a while", async () => {
    vi.useFakeTimers();
    try {
      const { tap } = phone();
      await tap("Start camera");
      expect(screen.getByRole("status")).not.toHaveTextContent("same Wi-Fi");
      act(() => void vi.advanceTimersByTime(15_000));
      expect(screen.getByRole("status")).toHaveTextContent("same Wi-Fi");
    } finally {
      vi.useRealTimers();
    }
  });
});
