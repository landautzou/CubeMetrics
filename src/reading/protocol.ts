import type { Reading } from "../tracking/readings";

export type ToReader =
  | { type: "start"; reader: ArrayBuffer; detector: ArrayBuffer }
  | { type: "frame"; frame: VideoFrame; at: number }
  | { type: "finish" }
  | { type: "time" };

export type FromReader =
  | { type: "ready"; adapter: string }
  | { type: "readings"; readings: Reading[]; lag: number; gpuMs: number }
  | { type: "finished" }
  | { type: "timed"; ms: number; frames: number }
  | { type: "failed"; reason: string };
