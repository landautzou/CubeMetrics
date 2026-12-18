export const VIDEO_FOLDER = "videos";

export interface VideoJob {
  job: number;
  name: string;
  video: Blob;
}

export type VideoJobResult = { job: number; ok: true } | { job: number; ok: false; name: string; message: string };

const isNotFound = (error: unknown) => error instanceof DOMException && error.name === "NotFoundError";

export function videoFilesProblem(): string | null {
  const opfs = typeof navigator !== "undefined" && typeof navigator.storage?.getDirectory === "function";
  return opfs && typeof Worker !== "undefined" ? null : "this browser has no private file storage (OPFS) for video.";
}

async function videoFolder(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(VIDEO_FOLDER, { create: true });
}

export function opfsVideoFiles() {
  let worker: Worker | null = null;
  let lastJob = 0;
  const waiting = new Map<number, { resolve: () => void; reject: (error: Error) => void }>();

  const failAll = (error: Error) => {
    for (const job of waiting.values()) job.reject(error);
    waiting.clear();
    worker?.terminate();
    worker = null;
  };
  const writer = () => {
    if (worker) return worker;
    worker = new Worker(new URL("./videoWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<VideoJobResult>) => {
      const job = waiting.get(data.job);
      waiting.delete(data.job);
      if (data.ok) job?.resolve();
      else job?.reject(new DOMException(data.message, data.name));
    };
    worker.onerror = (event) => failAll(new Error(event.message || "the video writer stopped"));
    return worker;
  };

  return {
    save: (name: string, video: Blob) =>
      new Promise<void>((resolve, reject) => {
        const job = ++lastJob;
        waiting.set(job, { resolve, reject });
        writer().postMessage({ job, name, video } satisfies VideoJob);
      }),
    load: async (name: string): Promise<Blob | null> => {
      try {
        return await (await (await videoFolder()).getFileHandle(name)).getFile();
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },
    remove: async (name: string) => {
      try {
        await (await videoFolder()).removeEntry(name);
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    },
  };
}
