import { CAMERA } from "../tracking/naming";
import type { Places } from "../hands/places";
import {
  adoptPosition,
  adoptWrists,
  cameraOf,
  camerasFrom,
  choicesFrom,
  NO_CAMERAS,
  packCameras,
  withPosition,
  withWrists,
} from "./cameras";

const zone = { x: 0, y: 0, width: 2, height: 1 };
const look = { width: 2, height: 1, values: new Uint8Array([1, 200]) };
const PLACES: Places = { zones: { left: zone, right: zone }, looks: { left: [look], right: [look] } };
const device = (kind: MediaDeviceKind, deviceId: string, label: string) => ({ kind, deviceId, label });

describe("the list of cameras", () => {
  it("holds only cameras, without the USB numbers Chrome adds, and tells two of the same apart", () => {
    const devices = [
      device("audioinput", "m", "Microphone"),
      device("videoinput", "a", "HD Pro Webcam C920 (046d:082d)"),
      device("videoinput", "b", "Integrated Camera"),
      device("videoinput", "c", "HD Pro Webcam C920 (046d:082d)"),
    ];
    expect(choicesFrom(devices)).toEqual([
      { id: "a", name: "HD Pro Webcam C920" },
      { id: "b", name: "Integrated Camera" },
      { id: "c", name: "HD Pro Webcam C920 2" },
    ]);
  });

  it("is empty before the camera is allowed, when the browser hides the names", () => {
    expect(choicesFrom([device("videoinput", "", "")])).toEqual([]);
  });

  it("names the camera a stream comes from, or neither id nor name when the browser gives none", () => {
    const track = { label: "Pixel 9 (Windows Virtual Camera)", getSettings: () => ({ deviceId: "p" }) };
    expect(cameraOf({ getVideoTracks: () => [track] } as unknown as MediaStream)).toEqual({
      id: "p",
      name: "Pixel 9 (Windows Virtual Camera)",
    });
    expect(cameraOf({ getVideoTracks: () => [] } as unknown as MediaStream)).toEqual({ id: "", name: "" });
  });
});

describe("what is kept for each camera", () => {
  const full = withWrists(withPosition(NO_CAMERAS, "a", CAMERA), "b", PLACES);

  it("comes back the same from storage", () => {
    const chosen = { ...full, chosen: { id: "b", name: "Phone" } };
    expect(camerasFrom(JSON.parse(JSON.stringify(packCameras(chosen))))).toEqual(chosen);
  });

  it("drops only what can't be read", () => {
    const raw = { chosen: { id: 3 }, positions: { a: CAMERA, b: { matrix: [1] } }, wrists: { c: "no" } };
    expect(camerasFrom(raw)).toEqual(withPosition(NO_CAMERAS, "a", CAMERA));
    for (const nothing of [null, "x", 4]) expect(camerasFrom(nothing)).toEqual(NO_CAMERAS);
  });

  it("gives what was learned before to the first default camera, and to no other", () => {
    const first = adoptWrists(adoptPosition(NO_CAMERAS, "a", CAMERA), "a", PLACES);
    expect(first.positions.get("a")).toBe(CAMERA);
    expect(first.wrists.get("a")).toBe(PLACES);
    expect(adoptWrists(adoptPosition(first, "b", CAMERA), "b", PLACES)).toEqual(first);
    const chosen = { ...NO_CAMERAS, chosen: { id: "b", name: "Phone" } };
    expect(adoptWrists(adoptPosition(chosen, "b", CAMERA), "b", PLACES)).toEqual(chosen);
  });
});
