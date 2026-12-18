import { act, renderHook } from "@testing-library/react";
import type { Platform } from "../platform/browser";
import { useCapture } from "./useCapture";

function fakeStream() {
  const stop = vi.fn<() => void>();
  const stream = { getTracks: () => [{ stop }, { stop }] } as unknown as MediaStream;
  return { stream, stop };
}

function pending<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup() {
  const cameras: ReturnType<typeof pending<MediaStream>>[] = [];
  const release = vi.fn<(url: string) => void>();
  const deps: Pick<Platform, "openCamera" | "openVideoFile"> = {
    openCamera: vi.fn<Platform["openCamera"]>(() => {
      const next = pending<MediaStream>();
      cameras.push(next);
      return next.promise;
    }),
    openVideoFile: vi.fn<Platform["openVideoFile"]>((file) => {
      const url = `blob:${file.name}`;
      return { url, release: () => release(url) };
    }),
  };
  const hook = renderHook(() => useCapture(deps));
  const grantCamera = async (index = 0) => {
    const camera = fakeStream();
    await act(async () => cameras[index]!.resolve(camera.stream));
    return camera;
  };
  const frames = (count: number, fps: number, start = 0) =>
    act(() => {
      for (let i = 0; i < count; i++) hook.result.current.frame({ time: start + i / fps, width: 1280, height: 720 });
    });
  return { hook, deps, cameras, release, grantCamera, frames, current: () => hook.result.current.capture };
}

const video = (name: string) => new File(["frames"], name, { type: "video/mp4" });

describe("choosing a source", () => {
  it("starts closed, and opening the panel waits for a choice", () => {
    const { hook, current } = setup();
    expect(current()).toEqual({ status: "closed" });
    act(() => hook.result.current.open());
    expect(current()).toEqual({ status: "choosing" });
  });

  it("waits for camera permission, then measures the camera's frames", async () => {
    const { hook, deps, current, grantCamera } = setup();
    act(() => hook.result.current.open());
    act(() => hook.result.current.camera());
    expect(deps.openCamera).toHaveBeenCalledTimes(1);
    expect(current()).toEqual({ status: "opening" });
    const { stream } = await grantCamera();
    expect(current()).toEqual({ status: "measuring", source: { kind: "camera", stream }, times: [] });
  });

  it("says so when the camera is refused, with no source", async () => {
    const { hook, cameras, current } = setup();
    act(() => hook.result.current.camera());
    await act(async () => cameras[0]!.reject(new DOMException("Permission denied", "NotAllowedError")));
    expect(current()).toMatchObject({ status: "rejected", source: null, reason: expect.stringMatching(/denied/i) });
  });

  it("says no camera could be opened when there is none", async () => {
    const { hook, cameras, current } = setup();
    act(() => hook.result.current.camera());
    await act(async () => cameras[0]!.reject(new DOMException("Requested device not found", "NotFoundError")));
    expect(current()).toMatchObject({ status: "rejected", source: null, reason: expect.stringMatching(/no camera/i) });
  });

  it("measures a chosen file by name and URL", () => {
    const { hook, deps, current } = setup();
    const file = video("solve.mp4");
    act(() => hook.result.current.file(file));
    expect(deps.openVideoFile).toHaveBeenCalledWith(file);
    expect(current()).toMatchObject({
      status: "measuring",
      source: { kind: "file", name: "solve.mp4", url: "blob:solve.mp4" },
    });
  });
});

describe("measuring the frame rate", () => {
  it("accepts 30 frames 1/60 s apart as 60 fps footage, with the frame size", () => {
    const { hook, frames, current } = setup();
    act(() => hook.result.current.file(video("solve.mp4")));
    frames(29, 60);
    expect(current()).toMatchObject({ status: "measuring" });
    frames(1, 60, 29 / 60);
    expect(current()).toMatchObject({ status: "accepted", standard: 60, width: 1280, height: 720 });
    expect(current()).toHaveProperty("fps", expect.closeTo(60, 6));
  });

  it("accepts 29.97 fps phone video as 30 fps footage", () => {
    const { hook, frames, current } = setup();
    act(() => hook.result.current.file(video("phone.mov")));
    frames(30, 30_000 / 1001);
    expect(current()).toMatchObject({ status: "accepted", standard: 30 });
  });

  it("rejects 24 fps footage, naming the rate and asking for 30 or 60 fps", () => {
    const { hook, frames, current } = setup();
    act(() => hook.result.current.file(video("film.mp4")));
    frames(30, 24);
    expect(current()).toMatchObject({ status: "rejected", source: { kind: "file", name: "film.mp4" } });
    const { reason } = current() as { reason: string };
    expect(reason).toMatch(/24\.0 fps/);
    expect(reason).toMatch(/30 or 60 fps/);
    expect(reason).not.toMatch(/light/);
  });

  it("blames low light when a webcam runs slow", async () => {
    const { hook, frames, current, grantCamera } = setup();
    act(() => hook.result.current.camera());
    await grantCamera();
    frames(30, 15);
    expect((current() as { reason: string }).reason).toMatch(/15\.0 fps.*30 or 60 fps.*light|light.*15\.0 fps/s);
  });

  it("keeps the verdict while later frames arrive", () => {
    const { hook, frames, current } = setup();
    act(() => hook.result.current.file(video("solve.mp4")));
    frames(30, 60);
    const verdict = current();
    frames(30, 24, 1);
    expect(current()).toBe(verdict);
  });

  it("ignores frames when no footage is being measured", () => {
    const { hook, frames, current } = setup();
    act(() => hook.result.current.open());
    frames(30, 60);
    expect(current()).toEqual({ status: "choosing" });
  });
});

describe("letting go of the footage", () => {
  it("stops every camera track when a file is chosen instead", async () => {
    const { hook, grantCamera } = setup();
    act(() => hook.result.current.camera());
    const { stop } = await grantCamera();
    expect(stop).not.toHaveBeenCalled();
    act(() => hook.result.current.file(video("solve.mp4")));
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it("releases the file URL when the panel closes or another file is chosen", () => {
    const { hook, release, current } = setup();
    act(() => hook.result.current.file(video("first.mp4")));
    act(() => hook.result.current.file(video("second.mp4")));
    expect(release.mock.calls).toEqual([["blob:first.mp4"]]);
    act(() => hook.result.current.close());
    expect(release.mock.calls).toEqual([["blob:first.mp4"], ["blob:second.mp4"]]);
    expect(current()).toEqual({ status: "closed" });
  });

  it("keeps the footage from measuring to verdict without releasing it", () => {
    const { hook, release, frames } = setup();
    act(() => hook.result.current.file(video("solve.mp4")));
    frames(30, 60);
    expect(release).not.toHaveBeenCalled();
  });

  it("stops the camera when the screen goes away", async () => {
    const { hook, grantCamera } = setup();
    act(() => hook.result.current.camera());
    const { stop } = await grantCamera();
    hook.unmount();
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it("stops a camera that opens after the user chose a file, and keeps the file", async () => {
    const { hook, current, grantCamera } = setup();
    act(() => hook.result.current.camera());
    act(() => hook.result.current.file(video("solve.mp4")));
    const { stop } = await grantCamera();
    expect(stop).toHaveBeenCalledTimes(2);
    expect(current()).toMatchObject({ status: "measuring", source: { kind: "file" } });
  });

  it("stops a camera that opens after the panel closed, and stays closed", async () => {
    const { hook, current, grantCamera } = setup();
    act(() => hook.result.current.camera());
    act(() => hook.result.current.close());
    const { stop } = await grantCamera();
    expect(stop).toHaveBeenCalledTimes(2);
    expect(current()).toEqual({ status: "closed" });
  });

  it("uses only the latest of two camera requests", async () => {
    const { hook, current, grantCamera } = setup();
    act(() => hook.result.current.camera());
    act(() => hook.result.current.camera());
    const second = await grantCamera(1);
    const first = await grantCamera(0);
    expect(first.stop).toHaveBeenCalledTimes(2);
    expect(second.stop).not.toHaveBeenCalled();
    expect(current()).toMatchObject({ source: { kind: "camera", stream: second.stream } });
  });

  it("drops a refusal that arrives after the user moved on", async () => {
    const { hook, cameras, current } = setup();
    act(() => hook.result.current.camera());
    act(() => hook.result.current.file(video("solve.mp4")));
    await act(async () => cameras[0]!.reject(new DOMException("Permission denied", "NotAllowedError")));
    expect(current()).toMatchObject({ status: "measuring", source: { kind: "file" } });
  });
});
