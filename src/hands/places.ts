import { SEARCH, type Patch } from "./wrists";

export interface Zone {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Side = "left" | "right";
export type Zones = Record<Side, Zone>;

export interface PictureSize {
  width: number;
  height: number;
}

export interface Places {
  zones: Zones;
  upright?: true;
  looks: Record<Side, Patch[]>;
}

export const SMALL_WIDTH = 320;
export const SMALL_HEIGHT = 180;

const WIDE: PictureSize = { width: SMALL_WIDTH, height: SMALL_HEIGHT };
const UPRIGHT: PictureSize = { width: SMALL_HEIGHT, height: SMALL_WIDTH };
export const smallSize = (upright: boolean) => (upright ? UPRIGHT : WIDE);

export const UPRIGHT_ZONES: Zones = {
  left: { x: 22, y: 170, width: 42, height: 27 },
  right: { x: 108, y: 176, width: 56, height: 36 },
};

export const FIRST_ZONES: Zones = {
  left: { x: 143, y: 53, width: 42, height: 27 },
  right: { x: 256, y: 87, width: 56, height: 36 },
};

export const SIDES = ["left", "right"] as const;

const within = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

export const moveZone = (zone: Zone, x: number, y: number, size: PictureSize): Zone => ({
  ...zone,
  x: within(Math.round(x), 0, size.width - zone.width),
  y: within(Math.round(y), 0, size.height - zone.height),
});

export function around({ left, right }: Zones, size: PictureSize): Zone {
  const x = Math.max(0, Math.min(left.x, right.x) - SEARCH);
  const y = Math.max(0, Math.min(left.y, right.y) - SEARCH);
  const to = (edge: "x" | "y", length: "width" | "height", most: number) =>
    Math.min(most, Math.max(left[edge] + left[length], right[edge] + right[length]) + SEARCH);
  return { x, y, width: to("x", "width", size.width) - x, height: to("y", "height", size.height) - y };
}

export function cut(from: Patch, area: Zone, zone: Zone, margin: number): Patch {
  const width = zone.width + 2 * margin;
  const height = zone.height + 2 * margin;
  const values = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = within(zone.y - margin + y - area.y, 0, from.height - 1) * from.width;
    for (let x = 0; x < width; x++)
      values[y * width + x] = from.values[row + within(zone.x - margin + x - area.x, 0, from.width - 1)]!;
  }
  return { width, height, values };
}

const encode = ({ width, height, values }: Patch) => ({ width, height, values: btoa(String.fromCharCode(...values)) });

export const packPlaces = ({ zones, upright, looks }: Places) => ({
  zones,
  ...(upright ? { upright } : {}),
  looks: { left: looks.left.map(encode), right: looks.right.map(encode) },
});

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function zoneFrom(raw: unknown, size: PictureSize): Zone | null {
  if (!isObject(raw)) return null;
  const { x, y, width, height } = raw;
  if (![x, y, width, height].every((v) => Number.isInteger(v) && (v as number) >= 0)) return null;
  const zone = { x, y, width, height } as Zone;
  const fits = zone.width > 0 && zone.height > 0;
  return fits && zone.x + zone.width <= size.width && zone.y + zone.height <= size.height ? zone : null;
}

function looksFrom(raw: unknown, zone: Zone): Patch[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const looks = raw.map((look): Patch | null => {
    if (!isObject(look) || look.width !== zone.width || look.height !== zone.height) return null;
    if (typeof look.values !== "string") return null;
    try {
      const values = Uint8Array.from(atob(look.values), (c) => c.charCodeAt(0));
      return values.length === zone.width * zone.height ? { width: zone.width, height: zone.height, values } : null;
    } catch {
      return null;
    }
  });
  return looks.every((look) => look !== null) ? looks : null;
}

export function placesFrom(raw: unknown): Places | null {
  if (!isObject(raw) || !isObject(raw.zones) || !isObject(raw.looks)) return null;
  const upright = raw.upright === true;
  const size = smallSize(upright);
  const left = zoneFrom(raw.zones.left, size);
  const right = zoneFrom(raw.zones.right, size);
  if (!left || !right) return null;
  const looks = { left: looksFrom(raw.looks.left, left), right: looksFrom(raw.looks.right, right) };
  if (!looks.left || !looks.right) return null;
  return {
    zones: { left, right },
    ...(upright ? { upright } : {}),
    looks: { left: looks.left, right: looks.right },
  };
}
