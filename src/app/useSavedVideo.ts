import { useCallback, useEffect, useRef, useState } from "react";
import type { Platform } from "../platform/browser";
import { videoFilename } from "../formats/filenames";
import { checkPersistence, formatBytes, removeSolve, removeVideo, saveVideo } from "../storage/library";
import type { SavedSolve, SolveStore } from "../storage/solveStore";
import type { FootageChoice } from "../viz/CameraPanel";
import type { PopupVideo } from "../viz/SolvePopup";
import type { StorageInfo } from "../viz/OptionDialog";
import type { CaptureProblem, CaptureSource, useCapture } from "./useCapture";
import { useFootage } from "./useFootage";

const GB = 1_000_000_000;
const NOT_PERSISTENT =
  "The browser has not granted persistent storage, so it may clear your times when disk space runs low. Export them from the ☰ menu now and then.";

type Saved = { ok: true } | { ok: false; message: string };

interface Attach {
  solveId: number;
  number: number;
  file: File;
  source: CaptureSource;
  cameraWasOn: boolean;
}

const PAUSES_WEBCAM =
  "Checking the file pauses the webcam and discards the last solve's unsaved video. Attach it anyway?";

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

function frameRateRefusal(problem: CaptureProblem): string {
  return problem.kind === "slow"
    ? `it measured ${problem.fps.toFixed(1)} fps, and saved video must be 30 or 60 fps.`
    : "it could not be played.";
}

function withoutVideo({ video: _video, ...solve }: SavedSolve): SavedSolve {
  return solve;
}

export function useSavedVideo(options: {
  deps: Pick<Platform, "record" | "confirm" | "download" | "storage">;
  store: SolveStore;
  camera: ReturnType<typeof useCapture>;
  capGb: number;
  solves: SavedSolve[];
  findSolve: (id: number) => SavedSolve | null;
  changeSolve: (id: number, update: (solve: SavedSolve) => SavedSolve) => void;
  notify: (text: string) => void;
}) {
  const { deps, store, camera, capGb, solves, findSolve, changeSolve, notify } = options;
  const { capture } = camera;
  const recordable =
    !store.videoProblem && capture.status === "accepted" && capture.source.kind === "camera"
      ? capture.source.stream
      : null;
  const footage = useFootage(deps.record, recordable, notify);
  const attach = useRef<Attach | null>(null);
  const [persistence, setPersistence] = useState<StorageInfo["persistence"]>("checking");

  const keep = useCallback(
    async (solveId: number, video: Blob): Promise<Saved> => {
      const solve = findSolve(solveId);
      if (!solve) return { ok: false, message: "Video not saved: its solve was deleted." };
      const saved = solves.reduce((sum, s) => sum + (s.id === solveId ? 0 : (s.video?.bytes ?? 0)), 0);
      const result = await saveVideo(store, solve, video, { cap: capGb * GB, saved });
      if (!result.ok) return result;
      if (!findSolve(solveId)) {
        await removeSolve(store, result.solve).catch(() => {});
        return { ok: false, message: "Video not saved: its solve was deleted." };
      }
      changeSolve(solveId, (s) => ({ ...s, video: result.solve.video }));
      return { ok: true };
    },
    [store, capGb, solves, findSolve, changeSolve],
  );

  useEffect(() => {
    let live = true;
    void checkPersistence(store, deps.storage).then((granted) => {
      if (!live) return;
      setPersistence(granted ? "granted" : "not granted");
      if (!granted) notify(NOT_PERSISTENT);
    });
    return () => {
      live = false;
    };
  }, [store, deps, notify]);

  useEffect(() => {
    const target = attach.current;
    if (!target) return;
    const { solveId, number, file } = target;
    if (camera.source !== target.source) {
      attach.current = null;
      return;
    }
    if (capture.status !== "accepted" && capture.status !== "rejected") return;
    attach.current = null;
    if (capture.status === "accepted")
      void keep(solveId, file).then((result) =>
        notify(result.ok ? `Saved ${file.name} as the video of solve No. ${number}.` : result.message),
      );
    else notify(`${file.name} was not saved to solve No. ${number}: ${frameRateRefusal(capture.problem)}`);
    if (target.cameraWasOn) camera.camera();
  }, [capture, camera, keep, notify]);

  const shown = footage.footage;
  const choice: FootageChoice | null = shown && {
    size: formatBytes(shown.video.size),
    saving: shown.saving,
    onSave: () => {
      footage.saving(true);
      void keep(shown.solveId, shown.video).then((result) => {
        if (result.ok) return footage.discard();
        notify(result.message);
        footage.saving(false);
      });
    },
    onDiscard: footage.discard,
  };

  const download = async (solve: SavedSolve, number: number) => {
    const ref = solve.video;
    if (!ref) return;
    const video = await store.loadVideo(ref.id).catch(() => null);
    if (!video) return notify("The saved video could not be read.");
    deps.download(videoFilename(number, new Date(solve.date * 1000), ref.type), video);
  };

  const popup = (solve: SavedSolve, number: number, close: () => void): PopupVideo => ({
    size: solve.video ? formatBytes(solve.video.bytes) : null,
    canAttach: !store.videoProblem,
    onAttach: (file) => {
      if (shown && !deps.confirm(PAUSES_WEBCAM)) return;
      close();
      const cameraWasOn = capture.status !== "closed" && camera.source?.kind !== "file";
      attach.current = { solveId: solve.id, number, file, cameraWasOn, source: camera.file(file) };
    },
    onDownload: () => void download(solve, number),
    onDelete: () => {
      if (!deps.confirm("Delete this solve's saved video? It can't be recovered.")) return;
      removeVideo(store, solve).then(
        () => changeSolve(solve.id, withoutVideo),
        (error: unknown) => notify(`The video could not be deleted: ${reason(error)}`),
      );
    },
  });

  const storageInfo: StorageInfo = {
    saved: formatBytes(solves.reduce((sum, s) => sum + (s.video?.bytes ?? 0), 0)),
    persistence,
    onPersist: () => void store.persist().then((granted) => setPersistence(granted ? "granted" : "not granted")),
  };

  return {
    choice,
    popup,
    storageInfo,
    startFootage: footage.start,
    discardFootage: footage.discard,
    cancelFootage: footage.cancel,
    finishFootage: footage.finish,
    forgetSolve: (id: number) => {
      if (shown?.solveId === id) footage.discard();
    },
  };
}
