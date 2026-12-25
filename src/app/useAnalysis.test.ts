import { act, renderHook, waitFor } from "@testing-library/react";
import type { FromSearch, ToSearch } from "../analysis/protocol";
import type { AnalysisPlatform } from "../platform/browser";
import type { FromReader, ToReader } from "../reading/protocol";
import { memorySolveStore } from "../storage/memorySolveStore";
import { CAMERA } from "../tracking/naming";
import { useAnalysis } from "./useAnalysis";

const FILES: Record<string, string> = {
  reader: "model",
  detector: "model",
  habits: JSON.stringify({ uses: ["R"], camera: CAMERA }),
};
const STREAM = {} as MediaStream;

async function setup() {
  const readers: { sent: ToReader[]; say: (message: FromReader) => void; stopped: boolean }[] = [];
  const searched: ToSearch[] = [];
  let answer: (message: FromSearch) => void = () => {};
  let film: (frame: VideoFrame, at: number, arrivedAt: number) => void = () => {};
  const analysis: AnalysisPlatform = {
    problem: null,
    files: { read: async (file) => (FILES[file] ? new Blob([FILES[file]]) : null), write: async () => {} },
    siteFile: async () => null,
    setupFolder: async () => null,
    startReader: () => {
      const reader: (typeof readers)[number] = { sent: [], say: () => {}, stopped: false };
      readers.push(reader);
      return {
        post: (message) => void reader.sent.push(message),
        listen: (heard) => void (reader.say = heard),
        stop: () => void (reader.stopped = true),
      };
    },
    startSearch: () => ({
      post: (message) => void searched.push(message),
      listen: (heard) => void (answer = heard),
      stop: () => {},
    }),
    startFollow: () => ({ post: () => {}, listen: () => {}, stop: () => {} }),
    watchFrames: (_, seen) => {
      film = seen;
      return () => {};
    },
  };
  const notify = vi.fn<(text: string) => void>();
  const store = memorySolveStore();
  const watcherRef = { current: null };
  const hook = renderHook(() =>
    useAnalysis({
      analysis,
      store,
      stream: STREAM,
      setupOpen: false,
      scramble: "R U",
      checkScramble: true,
      notify,
      onFault: () => {},
      onAnalysed: () => {},
      watcherRef,
    }),
  );
  const loaded = (count: number) =>
    waitFor(() => expect(readers.map((r) => r.sent[0]?.type)).toEqual(Array(count).fill("start")));
  await loaded(1);
  const close = vi.fn<() => void>();
  return {
    readers,
    searched,
    notify,
    loaded,
    close,
    answer: (message: FromSearch) => act(() => answer(message)),
    film: (at: number) => act(() => film({ close } as unknown as VideoFrame, at, at)),
    say: (reader: number, message: FromReader) => act(() => readers[reader]!.say(message)),
    arm: () => act(() => hook.result.current.arm("R U")),
  };
}

const READY: FromReader = { type: "ready", adapter: "test" };
const frames = (sent: ToReader[]) => sent.filter((m) => m.type === "frame");

describe("the reader behind the analysis", () => {
  it("lets a slow reader leave out frames between solves, but not a solve's", async () => {
    const { readers, say, film, arm } = await setup();
    say(0, READY);
    film(100);
    arm();
    film(200);
    expect(frames(readers[0]!.sent).map((m) => [m.at, m.spare])).toEqual([
      [100, true],
      [200, undefined],
    ]);
  });

  it("starts the reader again when it breaks, says so once, and reads the next solve", async () => {
    const { readers, searched, notify, loaded, say, film, arm } = await setup();
    say(0, READY);
    arm();
    film(100);
    say(0, { type: "cube", sights: [] });
    say(0, { type: "failed", reason: "The graphics card was lost: driver reset" });
    say(0, { type: "failed", reason: "The graphics card was lost: driver reset" });
    await loaded(2);
    expect(readers[0]!.stopped).toBe(true);
    say(1, READY);
    arm();
    film(200);
    expect(frames(readers[1]!.sent).map((m) => m.at)).toEqual([200]);
    expect(searched.filter((m) => m.type === "start")).toHaveLength(2);
    expect(notify).toHaveBeenCalledExactlyOnceWith("Solve analysis: The graphics card was lost: driver reset");
  });

  it("does not start the reader again when it breaks before it has read anything", async () => {
    const { readers, say, film } = await setup();
    say(0, READY);
    film(100);
    say(0, { type: "failed", reason: "out of memory" });
    await act(async () => {});
    expect(readers).toHaveLength(1);
  });

  it("does not keep starting a reader that never gets ready", async () => {
    const { readers, close, say, film } = await setup();
    say(0, { type: "failed", reason: "not a model" });
    await act(async () => {});
    film(100);
    expect(readers).toHaveLength(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
});
