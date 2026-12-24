import type { KitPart } from "./kit";

export const SITE_NAMES: Record<KitPart, string> = {
  reader: "models/reader.onnx",
  detector: "models/detector.onnx",
  algorithms: "jperm.json",
  habits: "habits.json",
};

export const SETUP_FOLDER = "setup-folder.json";
export const FROM_FOLDER = "x-setup-folder";

export interface SetupFolder {
  path: string;
  found: boolean;
}
