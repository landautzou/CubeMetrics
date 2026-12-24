import type { ScrambleState } from "../tracking/follow";
import type { Reading } from "../tracking/readings";

export type ToFollow = { type: "start"; scramble: string } | { type: "readings"; readings: Reading[] };

export type FromFollow =
  { type: "scramble"; scramble: string; state: ScrambleState } | { type: "failed"; scramble: string; reason: string };
