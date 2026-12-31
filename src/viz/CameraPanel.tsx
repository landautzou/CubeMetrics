import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { FrameRateStandard, FrameSample } from "../video/frameRate";

export type PanelVideo = { kind: "camera"; stream: MediaStream } | { kind: "file"; url: string };

export type CameraView = {
  source: { kind: "camera"; name?: string } | { kind: "file"; name: string };
  state:
    | { kind: "opening" }
    | { kind: "measuring"; frames: number; of: number }
    | { kind: "accepted"; standard: FrameRateStandard; width: number; height: number }
    | { kind: "rejected"; title: string; text: string };
};

export const isUpright = (view: CameraView | null) =>
  view?.state.kind === "accepted" && view.state.height > view.state.width;

const ICON = { camera: "\ue90f", file: "\ue913" } as const;

function frameTime(video: PanelVideo, now: number, metadata: VideoFrameCallbackMetadata): number {
  if (video.kind === "file") return metadata.mediaTime;
  return (metadata.captureTime ?? now) / 1000;
}

function useEachFrame(
  element: RefObject<HTMLVideoElement | null>,
  video: PanelVideo | null,
  onFrame: (frame: FrameSample) => void,
) {
  const latest = useRef(onFrame);
  useLayoutEffect(() => {
    latest.current = onFrame;
  });

  useEffect(() => {
    const el = element.current;
    if (!el || !video || !("requestVideoFrameCallback" in el)) return;
    let handle = 0;
    const next: VideoFrameRequestCallback = (now, metadata) => {
      latest.current({ time: frameTime(video, now, metadata), width: metadata.width, height: metadata.height });
      handle = el.requestVideoFrameCallback(next);
    };
    handle = el.requestVideoFrameCallback(next);
    return () => el.cancelVideoFrameCallback(handle);
  }, [element, video]);
}

function StatusText({ state }: { state: CameraView["state"] }) {
  switch (state.kind) {
    case "opening":
      return "Starting camera…";
    case "measuring":
      return `Measuring frame rate · ${state.frames}/${state.of}`;
    case "accepted":
      return (
        <>
          <span className="cm-cam-dot" aria-hidden="true" /> {state.standard} fps · {state.width}×{state.height}
        </>
      );
    case "rejected":
      return (
        <>
          <span className="cm-cam-dot" aria-hidden="true" /> {state.title}
        </>
      );
  }
}

export interface FootageChoice {
  prompt: string;
  saving: boolean;
  onSave: () => void;
}

function blurThen(action: () => void) {
  return (event: { currentTarget: HTMLElement }) => {
    event.currentTarget.blur();
    action();
  };
}

function FootageBar({ choice }: { choice: FootageChoice }) {
  return (
    <div className="cm-cam-footage" role="group" aria-label="Solve video">
      <span>{choice.prompt}</span>{" "}
      <input type="button" value="Save" disabled={choice.saving} onClick={blurThen(choice.onSave)} />
    </div>
  );
}

export function CameraPanel(props: {
  video: PanelVideo | null;
  view: CameraView;
  footage: FootageChoice | null;
  recalibrate: { ready: boolean; onClick: () => void } | null;
  onFrame: (frame: FrameSample) => void;
  onUnplayable: () => void;
}) {
  const { video, view } = props;
  const { source, state } = view;
  const element = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = element.current;
    if (!el || video?.kind !== "camera") return;
    el.srcObject = video.stream;
    return () => {
      el.srcObject = null;
    };
  }, [video]);
  useEachFrame(element, video, props.onFrame);

  return (
    <section
      className={`cm-camera cm-camera-${state.kind} cm-camera-from-${view.source.kind}`}
      data-upright={isUpright(view) || undefined}
      aria-label="Camera"
    >
      <div className="cm-cam-stage">
        {video && (
          <video
            key={video.kind}
            ref={element}
            muted
            playsInline
            autoPlay
            src={video.kind === "file" ? video.url : undefined}
            loop={video.kind === "file"}
            onError={props.onUnplayable}
          />
        )}
        <div className="cm-cam-top">
          <div className="cm-cam-labels">
            <span className="cm-cam-pill cm-cam-source">
              <span className="icon" aria-hidden="true">
                {ICON[source.kind]}
              </span>{" "}
              {source.name || "Webcam"}
            </span>
            <span className="cm-cam-pill" role="status">
              <StatusText state={state} />
            </span>
          </div>
          {props.recalibrate && (
            <button
              type="button"
              className="cm-cam-pill cm-cam-recalibrate"
              title="Hold the cube white on top, green facing you, then click: it looks for 2 seconds and learns where the camera is"
              disabled={!props.recalibrate.ready}
              onClick={blurThen(props.recalibrate.onClick)}
            >
              Recalibrate
            </button>
          )}
        </div>
        {state.kind === "rejected" && (
          <div className="cm-cam-warning">
            <span className="icon cm-cam-warning-icon" aria-hidden="true">
              {ICON[source.kind]}
            </span>
            <p>{state.text}</p>
          </div>
        )}
        {state.kind === "measuring" && (
          <div className="cm-cam-progress" style={{ width: `${(100 * state.frames) / state.of}%` }} />
        )}
        {props.footage && <FootageBar choice={props.footage} />}
      </div>
    </section>
  );
}
