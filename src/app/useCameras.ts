import { useCallback, useEffect, useState } from "react";
import type { CameraList } from "../platform/browser";
import type { Places } from "../hands/places";
import type { Store } from "../storage/solveStore";
import type { Camera } from "../tracking/naming";
import {
  adoptPosition,
  adoptWrists,
  withPosition,
  withWrists,
  type CameraChoice,
  type Cameras,
} from "../video/cameras";
import { loadCameras, loadOldWrists, saveCameras } from "./savedData";

export function useCameras(storage: Store) {
  const [cameras, setCameras] = useState<Cameras>(() => loadCameras(storage));
  const [oldWrists] = useState<Places | null>(() => loadOldWrists(storage));
  useEffect(() => saveCameras(storage, cameras), [storage, cameras]);

  const choose = useCallback((chosen: CameraChoice) => setCameras((c) => ({ ...c, chosen })), []);
  const onPosition = useCallback((id: string, at: Camera) => setCameras((c) => withPosition(c, id, at)), []);
  const onOldPosition = useCallback((id: string, at: Camera) => setCameras((c) => adoptPosition(c, id, at)), []);
  const onWrists = useCallback((id: string, places: Places) => setCameras((c) => withWrists(c, id, places)), []);
  const onOldWrists = useCallback(
    (id: string) => {
      if (oldWrists) setCameras((c) => adoptWrists(c, id, oldWrists));
    },
    [oldWrists],
  );

  const forCamera = (id: string | null) => ({
    position: (id !== null && cameras.positions.get(id)) || null,
    places: (id !== null && cameras.wrists.get(id)) || null,
    learned: id === null ? cameras.positions.size > 0 : cameras.positions.has(id),
    taught: id === null ? cameras.wrists.size > 0 || oldWrists !== null : cameras.wrists.has(id),
  });

  return { cameras, forCamera, choose, onPosition, onOldPosition, onWrists, onOldWrists };
}

const NONE: CameraChoice[] = [];

export function useCameraList(platform: CameraList | undefined, open: boolean, stream: MediaStream | null) {
  const [list, setList] = useState(NONE);
  useEffect(() => {
    if (!platform || !open) return;
    let live = true;
    const look = () =>
      void platform.list().then(
        (found) => live && setList(found),
        () => live && setList(NONE),
      );
    look();
    const stopWatching = platform.watch(look);
    return () => {
      live = false;
      stopWatching();
    };
  }, [platform, open, stream]);
  return list;
}
