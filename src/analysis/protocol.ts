import type { Reading } from "../tracking/readings";
import type { AnalysisKit, Analysed } from "./analyse";

export type ToSearch =
  | { type: "start"; scramble: string; kit: AnalysisKit }
  | { type: "readings"; readings: Reading[] }
  | { type: "finish"; start: number };

export type FromSearch =
  | { type: "cube"; facelets: string }
  | { type: "analysed"; result: Analysed }
  | { type: "failed"; reason: string };
