import type { Reading } from "../tracking/readings";
import type { Ending } from "../tracking/ending";
import type { AnalysisKit, Analysed } from "./analyse";

export type ToSearch =
  | { type: "start"; scramble: string; kit: AnalysisKit }
  | { type: "readings"; readings: Reading[] }
  | { type: "finish"; start: number; stop: number };

export type FromSearch =
  | { type: "cube"; moves: string[] }
  | { type: "ending"; ending: Ending }
  | { type: "analysed"; result: Analysed }
  | { type: "failed"; reason: string };
