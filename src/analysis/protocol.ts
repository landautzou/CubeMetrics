import type { Reading } from "../tracking/readings";
import type { Drill } from "../tracking/drill";
import type { Ending } from "../tracking/ending";
import type { AnalysisKit, Analysed } from "./analyse";

export type ToSearch =
  | { type: "start"; scramble: string; drill: Drill | null; kit: AnalysisKit }
  | { type: "readings"; readings: Reading[] }
  | { type: "finish"; start: number; stop: number };

export type FromSearch =
  { type: "ending"; ending: Ending } | { type: "analysed"; result: Analysed } | { type: "failed"; reason: string };
