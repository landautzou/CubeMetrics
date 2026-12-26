import { act, renderHook } from "@testing-library/react";
import type { Platform } from "../platform/browser";
import type { CameraChoice } from "../video/cameras";
import { useCapture } from "./useCapture";

function fakeStream() {
  const stop = vi.fn<() => void>();
  const stream = { getTracks: () => [{ stop }, { stop }], getVideoTracks: () => [] } as unknown as MediaStream;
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

function namedStream(id: string, label: string) {
  const track = Object.assign(new EventTarget(), { label, getSettings: () => ({ deviceId: id }), stop: () => {} });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  return { stream, unplug: () => act(() => void track.dispatchEvent(new Event("ended"))) };
}

function setup(chosen: CameraChoice | null = null) {
  const onMissing = vi.fn<(wanted: CameraChoice) => void>();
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
  const hook = renderHook(() => useCapture(deps, { chosen, onMissing }));
  const grantCamera = async (index = 0) => {
    const camera = fakeStream();
    await act(async () => cameras[index]!.resolve(camera.stream));
    return camera;
  };
  const frames = (count: number, fps: number, start = 0) =>
    act(() => {
      for (let i = 0; i < count; i++) hook.result.current.frame({ time: start + i / fps, width: 1280, height: 720 });
    });
  return { hook, deps, cameras, release, grantCamera, onMissing, frames, current: () => hook.result.current.capture };
}

const video = (name: string) => new File(["frames"], name, { type: "video/mp4" });

describe("choosing a source", () => {
  it("starts closed", () => {
    const { current } = setup();
    expect(current()).toEqual({ status: "closed" });
  });

  it("waits for camera permission, then measures the camera's frames", async () => {
    const { hook, deps, current, grantCamera } = setup();
    act(() => hook.result.current.camera());
    expect(deps.openCamera).toHaveBeenCalledTimes(1);
    expect(current()).toEqual({ status: "opening" });
    const { stream } = await grantCamera();
    expect(current()).toEqual({ status: "measuring", source: { kind: "camera", stream }, times: [] });
  });

  it("rejects a refused camera as denied, with no source", async () => {
    const { hook, cameras, current } = setup();
    act(() => hook.result.current.camera());
    await act(async () => cameras[0]!.reject(new DOMException("Permission denied", "NotAllowedError")));
    expect(current()).toEqual({ status: "rejected", source: null, problem: { kind: "denied" } });
  });

  it("rejects a missing camera as unavailable, with no source", async () => {
    const { hook, cameras, current } = setup();
    act(() => hook.result.current.camera());
    await act(async () => cameras[0]!.reject(new DOMException("Requested device not found", "NotFoundError")));
    expect(current()).toEqual({ status: "rejected", source: null, problem: { kind: "unavailable" } });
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

describe("choosing which camera", () => {
  const PHONE = { id: "p", name: "Pixel 9" };
  const gone = () => new DOMException("gone", "OverconstrainedError");

  it("opens the chosen camera", async () => {
    const { hook, deps, onMissing, grantCamera, current } = setup(PHONE);
    act(() => hook.result.current.camera());
    expect(deps.openCamera).toHaveBeenLastCalledWith("p");
    await grantCamera();
    expect(current().status).toBe("measuring");
    expect(onMissing).not.toHaveBeenCalled();
  });

  it("opens the default camera when the chosen one is not connected, and says which is missing", async () => {
    const { hook, deps, cameras, onMissing, grantCamera, current } = setup(PHONE);
    act(() => hook.result.current.camera());
    await act(async () => cameras[0]!.reject(gone()));
    expect(vi.mocked(deps.openCamera).mock.calls).toEqual([["p"], []]);
    await grantCamera(1);
    expect(current().status).toBe("measuring");
    expect(onMissing).toHaveBeenCalledExactlyOnceWith(PHONE);
  });

  it("does not take another camera when the chosen one is blocked or busy", async () => {
    for (const name of ["NotAllowedError", "NotReadableError"]) {
      const { hook, deps, cameras, current } = setup(PHONE);
      act(() => hook.result.current.camera());
      await act(async () => cameras[0]!.reject(new DOMException("no", name)));
      expect(current().status).toBe("rejected");
      expect(deps.openCamera).toHaveBeenCalledTimes(1);
    }
  });

  it("goes back to the default camera when the one in use is unplugged", async () => {
    const { hook, deps, cameras, onMissing, frames, grantCamera, current } = setup();
    const { stream, unplug } = namedStream("p", "Pixel 9");
    act(() => hook.result.current.open(PHONE));
    await act(async () => cameras[0]!.resolve(stream));
    frames(30, 60);
    expect(current().status).toBe("accepted");
    unplug();
    expect(deps.openCamera).toHaveBeenLastCalledWith("p");
    await act(async () => cameras[1]!.reject(gone()));
    await grantCamera(2);
    expect(onMissing).toHaveBeenCalledExactlyOnceWith(PHONE);
    expect(current().status).toBe("measuring");
  });

  it("does not keep reopening a camera that ends before it is measured", async () => {
    const { hook, deps, cameras, current } = setup();
    const { stream, unplug } = namedStream("p", "Pixel 9");
    act(() => hook.result.current.camera());
    await act(async () => cameras[0]!.resolve(stream));
    unplug();
    expect(current()).toMatchObject({ status: "rejected", problem: { kind: "unavailable" } });
    expect(deps.openCamera).toHaveBeenCalledTimes(1);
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

  it("rejects 24 fps footage as too slow, keeping the measured rate and the file", () => {
    const { hook, frames, current } = setup();
    act(() => hook.result.current.file(video("film.mp4")));
    frames(30, 24);
    expect(current()).toMatchObject({
      status: "rejected",
      source: { kind: "file", name: "film.mp4" },
      problem: { kind: "slow", fps: expect.closeTo(24, 6) },
    });
  });

  it("rejects a slow webcam as too slow, keeping the camera", async () => {
    const { hook, frames, current, grantCamera } = setup();
    act(() => hook.result.current.camera());
    const { stream } = await grantCamera();
    frames(30, 15);
    expect(current()).toMatchObject({
      status: "rejected",
      source: { kind: "camera", stream },
      problem: { kind: "slow", fps: expect.closeTo(15, 6) },
    });
  });

  it("takes a slow webcam as soon as it keeps up, without opening it again", async () => {
    const { hook, deps, frames, current, grantCamera } = setup();
    act(() => hook.result.current.camera());
    const { stream, stop } = await grantCamera();
    frames(30, 20);
    const slow = current();
    frames(10, 30, 1.5);
    expect(current()).toBe(slow);
    frames(20, 30, 1.5 + 10 / 30);
    expect(current()).toMatchObject({ status: "accepted", source: { kind: "camera", stream }, standard: 30 });
    expect(deps.openCamera).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
  });

  it("does not measure a slow file again", () => {
    const { hook, frames, current } = setup();
    act(() => hook.result.current.file(video("film.mp4")));
    frames(30, 24);
    const slow = current();
    frames(60, 60, 2);
    expect(current()).toBe(slow);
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
    frames(30, 60);
    expect(current()).toEqual({ status: "closed" });
    act(() => hook.result.current.camera());
    frames(30, 60);
    expect(current()).toEqual({ status: "opening" });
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
