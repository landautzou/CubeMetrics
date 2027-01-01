import { parseCamera } from "../analysis/habits";
import { packPlaces, placesFrom, type Places } from "../hands/places";
import type { Camera } from "../tracking/naming";

export interface CameraChoice {
  id: string;
  name: string;
}

export interface Cameras {
  chosen: CameraChoice | null;
  positions: ReadonlyMap<string, Camera>;
  wrists: ReadonlyMap<string, Places>;
}

export const NO_CAMERAS: Cameras = { chosen: null, positions: new Map(), wrists: new Map() };

const USB_IDS = /\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i;

export const cameraName = (label: string) => label.replace(USB_IDS, "").trim();

const NAMED = new WeakMap<MediaStream, CameraChoice>();

export function named(stream: MediaStream, camera: CameraChoice): MediaStream {
  NAMED.set(stream, camera);
  return stream;
}

export function cameraOf(stream: MediaStream): CameraChoice {
  const known = NAMED.get(stream);
  if (known) return known;
  const track = stream.getVideoTracks()[0];
  return { id: track?.getSettings().deviceId ?? "", name: cameraName(track?.label ?? "") };
}

export function choicesFrom(devices: readonly Pick<MediaDeviceInfo, "kind" | "deviceId" | "label">[]): CameraChoice[] {
  const seen = new Map<string, number>();
  return devices.flatMap(({ kind, deviceId, label }) => {
    const name = cameraName(label);
    if (kind !== "videoinput" || !deviceId || !name) return [];
    const nth = (seen.get(name) ?? 0) + 1;
    seen.set(name, nth);
    return [{ id: deviceId, name: nth === 1 ? name : `${name} ${nth}` }];
  });
}

export const withPosition = (cameras: Cameras, id: string, position: Camera): Cameras => ({
  ...cameras,
  positions: new Map(cameras.positions).set(id, position),
});

export const withWrists = (cameras: Cameras, id: string, places: Places): Cameras => ({
  ...cameras,
  wrists: new Map(cameras.wrists).set(id, places),
});

export const adoptPosition = (cameras: Cameras, id: string, old: Camera): Cameras =>
  cameras.chosen === null && cameras.positions.size === 0 ? withPosition(cameras, id, old) : cameras;

export const adoptWrists = (cameras: Cameras, id: string, old: Places): Cameras =>
  cameras.chosen === null && cameras.wrists.size === 0 ? withWrists(cameras, id, old) : cameras;

export const packCameras = ({ chosen, positions, wrists }: Cameras) => ({
  chosen,
  positions: Object.fromEntries(positions),
  wrists: Object.fromEntries([...wrists].map(([id, places]) => [id, packPlaces(places)])),
});

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function entriesFrom<T>(raw: unknown, take: (value: unknown) => T | null): Map<string, T> {
  const kept = new Map<string, T>();
  if (!isObject(raw)) return kept;
  for (const [id, value] of Object.entries(raw)) {
    const taken = take(value);
    if (taken !== null) kept.set(id, taken);
  }
  return kept;
}

function choiceFrom(raw: unknown): CameraChoice | null {
  if (!isObject(raw) || typeof raw.id !== "string" || typeof raw.name !== "string") return null;
  return raw.id ? { id: raw.id, name: raw.name } : null;
}

export function camerasFrom(raw: unknown): Cameras {
  if (!isObject(raw)) return NO_CAMERAS;
  return {
    chosen: choiceFrom(raw.chosen),
    positions: entriesFrom(raw.positions, parseCamera),
    wrists: entriesFrom(raw.wrists, placesFrom),
  };
}
