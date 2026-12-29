import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import type { Glass, LookPlatform } from "../platform/browser";
import { lookOf, type Look, type Scene } from "../settings/look";
import type { Settings } from "../settings/settings";
import type { SolveStore } from "../storage/solveStore";
import type { OwnFiles, OwnKind } from "../viz/LookControls";
import type { Notify } from "./useNotices";

const FILES: Record<OwnKind, string> = { picture: "appearance-picture.jpg", font: "appearance-font" };
const USE: Record<OwnKind, Partial<Settings>> = { picture: { background: "own" }, font: { textFont: "own" } };
const BUILT_IN: Record<OwnKind, Partial<Settings>> = {
  picture: { background: "none" },
  font: { textFont: "schibsted" },
};
const KINDS: readonly OwnKind[] = ["picture", "font"];

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));
const neverChanges = () => () => {};

export function useScene(platform: LookPlatform | undefined): Pick<Scene, "dark"> {
  const dark = useSyncExternalStore(platform?.watchDark ?? neverChanges, () => platform?.dark() ?? false);
  return { dark };
}

export function usePaint(settings: Settings, { dark, picture }: Scene): Look {
  const look = useMemo(() => lookOf(settings, { dark, picture }), [settings, dark, picture]);
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    for (const [name, value] of Object.entries(look.vars)) style.setProperty(name, value);
    style.colorScheme = look.mode;
    document.querySelector("meta[name=theme-color]")?.setAttribute("content", look.vars["--board"]!);
  }, [look]);
  return look;
}

export function useGlass(
  platform: LookPlatform | undefined,
  look: Look,
  picture: { url: string; dim: number } | null,
): { canvas: RefObject<HTMLCanvasElement | null>; painted: boolean } {
  const canvas = useRef<HTMLCanvasElement>(null);
  const glass = useRef<Glass | null>(null);
  const [painted, setPainted] = useState(false);
  const on = look.glass !== null;
  useEffect(() => {
    if (!on || !canvas.current) return;
    glass.current = platform?.glass(canvas.current, setPainted) ?? null;
    return () => {
      glass.current?.release();
      glass.current = null;
      setPainted(false);
    };
  }, [on, platform]);
  const url = picture?.url;
  const dim = picture?.dim;
  useEffect(() => {
    if (!look.glass) return;
    const { backdrop, ...rest } = look.glass;
    glass.current?.paint({ ...rest, picture: url ?? backdrop, dim: dim ?? 0 });
  }, [look, url, dim, platform]);
  return { canvas, painted };
}

interface InUse {
  release: () => void;
  url?: string;
}

export function useOwnLook(options: {
  platform: LookPlatform | undefined;
  store: SolveStore;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  notify: Notify;
}): { url: string | null; files: OwnFiles } {
  const { platform, store, settings, onChange, notify } = options;
  const [ready, setReady] = useState(false);
  const [own, setOwn] = useState<Record<OwnKind, InUse | null>>({ picture: null, font: null });
  const inUse = useRef(own);

  const take = useCallback((kind: OwnKind, next: InUse | null) => {
    inUse.current[kind]?.release();
    inUse.current = { ...inUse.current, [kind]: next };
    setOwn(inUse.current);
  }, []);
  const open = useCallback(
    async (kind: OwnKind, file: Blob): Promise<InUse> =>
      kind === "picture" ? platform!.show(file) : { release: await platform!.font(file) },
    [platform],
  );

  useEffect(() => {
    if (!platform) return;
    let live = true;
    const load = async (kind: OwnKind) => {
      const file = await store.loadVideo(FILES[kind]);
      if (!file || !live) return;
      const opened = await open(kind, file);
      if (live) take(kind, opened);
      else opened.release();
    };
    void Promise.allSettled(KINDS.map(load)).then(() => live && setReady(true));
    return () => {
      live = false;
      for (const kind of KINDS) inUse.current[kind]?.release();
      inUse.current = { picture: null, font: null };
    };
  }, [platform, store, open, take]);

  const noPicture = ready && settings.background === "own" && !own.picture;
  const noFont = ready && settings.textFont === "own" && !own.font;
  useEffect(() => {
    if (!noPicture && !noFont) return;
    onChange({ ...(noPicture ? BUILT_IN.picture : {}), ...(noFont ? BUILT_IN.font : {}) });
    const what = noPicture && noFont ? "picture and font are" : noPicture ? "background picture is" : "text font is";
    notify(`Your own ${what} not on this computer. Choose again in Settings → Appearance.`);
  }, [noPicture, noFont, onChange, notify]);

  const pick = async (kind: OwnKind, file: File) => {
    try {
      if (!platform) throw new Error("this browser can't keep it.");
      const kept = kind === "picture" ? await platform.picture(file) : file;
      const opened = await open(kind, kept);
      try {
        await store.saveVideo(FILES[kind], kept);
      } catch (error) {
        opened.release();
        throw error;
      }
      take(kind, opened);
      onChange(USE[kind]);
    } catch (error) {
      notify(`${file.name} was not used: ${reason(error)}`);
    }
  };
  const remove = async (kind: OwnKind) => {
    try {
      await store.deleteVideo(FILES[kind]);
      take(kind, null);
      onChange(BUILT_IN[kind]);
    } catch (error) {
      notify(`It could not be removed: ${reason(error)}`);
    }
  };

  return {
    url: settings.background === "own" ? (own.picture?.url ?? null) : null,
    files: {
      has: { picture: own.picture !== null, font: own.font !== null },
      onPick: (kind, file) => void pick(kind, file),
      onRemove: (kind) => void remove(kind),
    },
  };
}
