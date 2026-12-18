import { useEffect, useLayoutEffect, useRef, type MouseEvent, type RefObject } from "react";
import type { FrameSample } from "../video/frameRate";

export type PanelVideo = { kind: "camera"; stream: MediaStream } | { kind: "file"; url: string };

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

const letGoOfFocus = (e: MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();

export function CameraPanel(props: {
  video: PanelVideo | null;
  status: string;
  onWebcam: () => void;
  onFile: (file: File) => void;
  onClose: () => void;
  onFrame: (frame: FrameSample) => void;
}) {
  const { video } = props;
  const element = useRef<HTMLVideoElement>(null);
  const picker = useRef<HTMLInputElement>(null);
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
    <section className="cm-camera cm-board" aria-label="Camera">
      <div className="cm-camera-bar">
        <button
          type="button"
          onClick={(e) => {
            letGoOfFocus(e);
            props.onWebcam();
          }}
        >
          Webcam
        </button>
        <button
          type="button"
          onClick={(e) => {
            letGoOfFocus(e);
            picker.current?.click();
          }}
        >
          Video file
        </button>
        <input
          ref={picker}
          type="file"
          accept="video/*"
          hidden
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) props.onFile(file);
          }}
        />
        <p className="cm-camera-status" role="status">
          {props.status}
        </p>
        <button
          type="button"
          onClick={(e) => {
            letGoOfFocus(e);
            props.onClose();
          }}
        >
          Close
        </button>
      </div>
      {video && (
        <video
          key={video.kind}
          ref={element}
          muted
          playsInline
          autoPlay
          src={video.kind === "file" ? video.url : undefined}
          loop={video.kind === "file"}
          controls={video.kind === "file"}
        />
      )}
    </section>
  );
}
