import { parseMoves, type Move } from "../cube/moves";

export interface Reading {
  at: number;
  present: Float32Array;
  stickers: Float32Array;
  pose: Float32Array;
}

export interface RecordedClip {
  name: string;
  scramble: string;
  startHold: Move[];
  moves: Move[];
  endsSolved: boolean;
  readings: Reading[];
}

export const FRAME_VALUES = 6 + 54 * 7 + 9;

function decode(base64: string): Uint8Array {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

function isRecorded(raw: unknown): raw is {
  name: string;
  scramble: string;
  startHold: string;
  moves: string;
  endsSolved: boolean;
  at: number[];
  data: string;
} {
  if (typeof raw !== "object" || raw === null) return false;
  const r = raw as Record<string, unknown>;
  return (
    ["name", "scramble", "startHold", "moves", "data"].every((key) => typeof r[key] === "string") &&
    typeof r.endsSolved === "boolean" &&
    Array.isArray(r.at) &&
    r.at.every((t) => typeof t === "number")
  );
}

export function unpackClip(raw: unknown): RecordedClip {
  if (!isRecorded(raw)) throw new Error("This is not a recorded clip");
  const bytes = decode(raw.data);
  if (bytes.length !== raw.at.length * FRAME_VALUES) {
    throw new Error(
      `${raw.name} has ${bytes.length} values for ${raw.at.length} frames, not ${FRAME_VALUES} per frame`,
    );
  }
  if (raw.at.some((at, i) => !Number.isFinite(at) || (i > 0 && at <= raw.at[i - 1]!))) {
    throw new Error(`${raw.name} has frame times out of order`);
  }
  const readings = raw.at.map((at, i) => {
    const frame = bytes.subarray(i * FRAME_VALUES, (i + 1) * FRAME_VALUES);
    const pose = Float32Array.from(frame.subarray(384), (v) => v / 127.5 - 1);
    return {
      at,
      present: Float32Array.from(frame.subarray(0, 6), (v) => v / 255),
      stickers: Float32Array.from(frame.subarray(6, 384), (v) => v / 255),
      pose,
    };
  });
  return {
    name: raw.name,
    scramble: raw.scramble,
    startHold: parseMoves(raw.startHold),
    moves: parseMoves(raw.moves),
    endsSolved: raw.endsSolved,
    readings,
  };
}
