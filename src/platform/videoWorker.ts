import { VIDEO_FOLDER, type VideoJob, type VideoJobResult } from "./videoFiles";

interface SyncAccessHandle {
  truncate: (size: number) => void;
  write: (data: Uint8Array, options: { at: number }) => number;
  flush: () => void;
  close: () => void;
}

type SyncFileHandle = FileSystemFileHandle & { createSyncAccessHandle: () => Promise<SyncAccessHandle> };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<VideoJob>) => void) | null;
  postMessage: (message: VideoJobResult) => void;
};

async function writeVideo(folder: FileSystemDirectoryHandle, name: string, video: Blob) {
  const file = (await folder.getFileHandle(name, { create: true })) as SyncFileHandle;
  const handle = await file.createSyncAccessHandle();
  try {
    handle.truncate(0);
    const reader = video.stream().getReader();
    let at = 0;
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      at += handle.write(chunk.value, { at });
    }
    handle.flush();
  } finally {
    handle.close();
  }
}

scope.onmessage = async ({ data }) => {
  let folder: FileSystemDirectoryHandle | null = null;
  try {
    const root = await navigator.storage.getDirectory();
    folder = await root.getDirectoryHandle(VIDEO_FOLDER, { create: true });
    await writeVideo(folder, data.name, data.video);
    scope.postMessage({ job: data.job, ok: true });
  } catch (error) {
    await folder?.removeEntry(data.name).catch(() => {});
    const { name, message } = error instanceof Error ? error : new Error(String(error));
    scope.postMessage({ job: data.job, ok: false, name, message });
  }
};
