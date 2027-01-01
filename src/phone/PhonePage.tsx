import { useCallback, useEffect, useRef, useState } from "react";
import type { PhoneEnd, Sending } from "../platform/phoneLink";

export type Facing = "environment" | "user";

export interface PhoneDeps {
  code: string | null;
  openCamera: (facing: Facing) => Promise<MediaStream>;
  send: ((options: { code: string; track: MediaStreamTrack; told: (state: Sending) => void }) => PhoneEnd) | null;
  stayAwake: () => () => void;
}

const SCAN =
  "Open CubeMetrics on your computer. Choose ☰, then Camera, then Set up camera, then Use your phone, and scan the code there.";
const NO_SERVER = "This copy of CubeMetrics can't connect a phone.";
const STATUS: Record<Sending, string> = {
  looking: "Looking for your computer. Keep CubeMetrics open there.",
  connecting: "Connecting to your computer…",
  sending: "Your computer has the picture. Stand the phone where a webcam would be, and keep this page open.",
  offline: "The internet can't be reached. Trying again…",
};
const NOT_FOUND =
  "If this stays here, put the phone and the computer on the same Wi-Fi. Some school and work networks don't let two devices talk to each other.";
const SLOW_MS = 15_000;

const isRefused = (error: unknown) => (error as { name?: string } | null)?.name === "NotAllowedError";
const problemWith = (error: unknown) =>
  isRefused(error)
    ? "The camera is not allowed. Allow it for this page in the browser's settings, then try again."
    : "The camera could not be opened. Close other apps that use it, then try again.";

const stopAll = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

function useSlow(state: Sending): boolean {
  const [slow, setSlow] = useState(false);
  const waiting = state === "looking" || state === "connecting";
  useEffect(() => {
    if (!waiting) return;
    const late = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(late);
      setSlow(false);
    };
  }, [waiting]);
  return slow;
}

export function PhonePage({ deps }: { deps: PhoneDeps }) {
  const { code, openCamera, send, stayAwake } = deps;
  const [facing, setFacing] = useState<Facing>("environment");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [state, setState] = useState<Sending>("looking");
  const slow = useSlow(state);
  const video = useRef<HTMLVideoElement>(null);
  const end = useRef<PhoneEnd | null>(null);
  const on = stream !== null;

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
    if (!stream) return;
    const track = stream.getVideoTracks()[0]!;
    end.current?.use(track);
    const ended = () => {
      setProblem("The camera stopped. Start it again.");
      setStream(null);
    };
    track.addEventListener("ended", ended);
    return () => {
      track.removeEventListener("ended", ended);
      stopAll(stream);
    };
  }, [stream]);

  const latest = useRef(stream);
  useEffect(() => {
    latest.current = stream;
  }, [stream]);
  useEffect(() => {
    const track = latest.current?.getVideoTracks()[0];
    if (!on || !code || !send || !track) return;
    const mine = send({ code, track, told: setState });
    end.current = mine;
    const leave = () => mine.stop();
    const letSleep = stayAwake();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      letSleep();
      leave();
      end.current = null;
    };
  }, [on, code, send, stayAwake]);

  const start = useCallback(
    async (wanted: Facing) => {
      setOpening(true);
      setProblem(null);
      try {
        setStream(await openCamera(wanted));
        setFacing(wanted);
      } catch (error) {
        setProblem(problemWith(error));
        setStream(null);
      } finally {
        setOpening(false);
      }
    },
    [openCamera],
  );

  return (
    <main className="ph">
      <h1>CubeMetrics phone camera</h1>
      {!send && <p>{NO_SERVER}</p>}
      {send && !code && <p>{SCAN}</p>}
      {send && code && (
        <>
          {on ? (
            <video ref={video} className={facing === "user" ? "ph-mirror" : undefined} autoPlay muted playsInline />
          ) : (
            <p>Your phone becomes the camera that watches you solve. The picture goes straight to your computer.</p>
          )}
          {problem && <p role="alert">{problem}</p>}
          {on && (
            <p role="status" data-state={state}>
              {STATUS[state]} {slow && NOT_FOUND}
            </p>
          )}
          <div className="ph-buttons">
            {on ? (
              <>
                <button
                  type="button"
                  disabled={opening}
                  onClick={() => void start(facing === "user" ? "environment" : "user")}
                >
                  {facing === "user" ? "Use the back camera" : "Use the front camera"}
                </button>
                <button type="button" onClick={() => setStream(null)}>
                  Stop
                </button>
              </>
            ) : (
              <button type="button" className="ph-main" disabled={opening} onClick={() => void start(facing)}>
                {opening ? "Starting…" : "Start camera"}
              </button>
            )}
          </div>
        </>
      )}
    </main>
  );
}
