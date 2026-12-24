import type { FromFollow, ToFollow } from "../analysis/followProtocol";
import type { FromSearch, ToSearch } from "../analysis/protocol";
import type { FromReader, ToReader } from "../reading/protocol";
import type { Zone } from "../hands/places";
import type { Patch } from "../hands/wrists";
import { smallPicture } from "./smallPicture";
import type { KitPart, KitSource } from "../analysis/kit";
import { FROM_FOLDER, SETUP_FOLDER, SITE_NAMES, type SetupFolder } from "../analysis/siteFiles";

export type KitFile = "reader" | "detector" | "algorithms" | "habits" | "timing";

const KIT_FOLDER = "analysis";
const FILE_NAMES: Record<KitFile, string> = {
  reader: "reader.onnx",
  detector: "detector.onnx",
  algorithms: "jperm.json",
  habits: "habits.json",
  timing: "timing.json",
};

export interface WorkerLink<In, Out> {
  post: (message: In, transfer?: Transferable[]) => void;
  listen: (heard: (message: Out) => void, broke: (reason: string) => void) => void;
  stop: () => void;
}

export interface SiteFile {
  blob: Blob;
  from: Exclude<KitSource, "kept">;
}

export interface AnalysisPlatform {
  problem: string | null;
  files: {
    read: (file: KitFile) => Promise<Blob | null>;
    write: (file: KitFile, data: Blob) => Promise<void>;
  };
  siteFile: (file: KitPart) => Promise<SiteFile | null>;
  setupFolder: () => Promise<SetupFolder | null>;
  startReader: () => WorkerLink<ToReader, FromReader>;
  startSearch: () => WorkerLink<ToSearch, FromSearch>;
  startFollow: () => WorkerLink<ToFollow, FromFollow>;
  watchFrames: (stream: MediaStream, seen: (frame: VideoFrame, at: number, arrivedAt: number) => void) => () => void;
  smallPicture?: (frame: VideoFrame, area: Zone) => Promise<Patch | null>;
}

interface TrackProcessor {
  readable: ReadableStream<VideoFrame>;
}
type TrackProcessorClass = new (init: { track: MediaStreamTrack }) => TrackProcessor;

const trackProcessor = () =>
  (globalThis as unknown as { MediaStreamTrackProcessor?: TrackProcessorClass }).MediaStreamTrackProcessor;

const onThisComputer = () => ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

async function fromSite<T>(name: string, take: (response: Response) => Promise<T>): Promise<T | null> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}${name}`);
    if (!response.ok || response.headers.get("content-type")?.includes("text/html")) return null;
    return await take(response);
  } catch {
    return null;
  }
}

async function siteFile(file: KitPart): Promise<SiteFile | null> {
  if (file === "algorithms" && !onThisComputer()) return null;
  return fromSite(SITE_NAMES[file], async (response) => ({
    blob: await response.blob(),
    from: response.headers.has(FROM_FOLDER) ? "folder" : "site",
  }));
}

async function setupFolder(): Promise<SetupFolder | null> {
  if (!onThisComputer()) return null;
  return fromSite(SETUP_FOLDER, (response) => response.json() as Promise<SetupFolder>);
}

const isNotFound = (error: unknown) => error instanceof DOMException && error.name === "NotFoundError";

async function kitFolder(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(KIT_FOLDER, { create: true });
}

function link<In, Out>(worker: Worker): WorkerLink<In, Out> {
  return {
    post: (message, transfer = []) => worker.postMessage(message, transfer),
    listen: (heard, broke) => {
      worker.onmessage = ({ data }: MessageEvent<Out>) => heard(data);
      worker.onerror = (event) => broke(event.message || "a worker stopped");
    },
    stop: () => worker.terminate(),
  };
}

function watchFrames(stream: MediaStream, seen: (frame: VideoFrame, at: number, arrivedAt: number) => void) {
  const Processor = trackProcessor();
  const track = stream.getVideoTracks()[0]?.clone();
  if (!Processor || !track) return () => {};
  const frames = new Processor({ track }).readable.getReader();
  let watching = true;
  const pump = async () => {
    for (let next = await frames.read(); !next.done; next = await frames.read()) {
      if (!watching) return next.value.close();
      seen(next.value, next.value.timestamp / 1000, performance.now());
    }
  };
  pump().catch(() => {});
  return () => {
    watching = false;
    track.stop();
    frames.cancel().catch(() => {});
  };
}

function analysisProblem(): string | null {
  if (typeof navigator === "undefined" || typeof navigator.storage?.getDirectory !== "function")
    return "this browser has no private file storage (OPFS) to keep the models in.";
  if (!("gpu" in navigator)) return "this browser cannot reach a graphics card (no WebGPU).";
  if (!trackProcessor()) return "this browser cannot hand camera frames to the reader (no MediaStreamTrackProcessor).";
  return null;
}

export function browserAnalysis(): AnalysisPlatform {
  return {
    problem: analysisProblem(),
    files: {
      read: async (file) => {
        try {
          return await (await (await kitFolder()).getFileHandle(FILE_NAMES[file])).getFile();
        } catch (error) {
          if (isNotFound(error)) return null;
          throw error;
        }
      },
      write: async (file, data) => {
        const writable = await (
          await (await kitFolder()).getFileHandle(FILE_NAMES[file], { create: true })
        ).createWritable();
        await writable.write(data);
        await writable.close();
      },
    },
    siteFile,
    setupFolder,
    startReader: () => link(new Worker(new URL("../reading/worker.ts", import.meta.url), { type: "module" })),
    startSearch: () => link(new Worker(new URL("../analysis/searchWorker.ts", import.meta.url), { type: "module" })),
    startFollow: () => link(new Worker(new URL("../analysis/followWorker.ts", import.meta.url), { type: "module" })),
    watchFrames,
    smallPicture,
  };
}
