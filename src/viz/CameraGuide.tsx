import { useEffect, useRef, type ReactNode } from "react";
import type { Finding } from "../analysis/cameraCheck";
import type { CameraChoice } from "../video/cameras";
import { isUpright, type CameraView } from "./CameraPanel";
import { PhoneSteps, type PhonePairing } from "./PhoneSteps";
import { SetupTabs } from "./SetupTabs";

const STEPS = ["Camera on", "Cube reader", "Cube in view"] as const;

type Told = { step: 0 | 1 | 2 | 3; text: ReactNode; press: { name: string; does: "camera" | "check" } | null };

export interface CameraGuideProps {
  problem: string | null;
  stream: MediaStream | null;
  camera: CameraView | null;
  cameras: readonly CameraChoice[];
  cameraId: string | null;
  phone: PhonePairing | null;
  canTime: boolean;
  timing: { keepsUp: boolean; text: string } | "timing" | null;
  check: Finding[] | "looking" | null;
  learned: boolean;
  note: string | null;
  onCamera: () => void;
  onChoose: (camera: CameraChoice) => void;
  onCheck: () => void;
  onHands: () => void;
  onClose: () => void;
}

function turnOn(camera: CameraView | null): Told {
  if (camera === null || camera.source.kind === "file")
    return {
      step: 0,
      text: "Your webcam watches you solve and works out every move. The picture never leaves this computer.",
      press: { name: "Turn camera on", does: "camera" },
    };
  if (camera.state.kind === "rejected")
    return {
      step: 0,
      text: `${camera.state.title}. ${camera.state.text}`,
      press: { name: "Try again", does: "camera" },
    };
  return {
    step: 0,
    text:
      camera.state.kind === "opening"
        ? "Allow the camera if the browser asks."
        : "Counting how many pictures a second the camera gives…",
    press: null,
  };
}

function tell({ stream, camera, canTime, check, learned }: CameraGuideProps): Told {
  if (stream === null) return turnOn(camera);
  if (!canTime)
    return {
      step: 1,
      text: "Getting the part that reads the cube. It is 49 MB, so this can take a minute. If it never ends, check your internet and reload the page.",
      press: null,
    };
  if (check === "looking")
    return { step: 2, text: "Keep still for 2 seconds…", press: { name: "Check", does: "check" } };
  const again = { name: "Check again", does: "check" } as const;
  if (check === null && !learned)
    return {
      step: 2,
      text: "Aim the camera at where you hold the cube when you solve. Hold the cube there, white on top and green facing you, and press Check.",
      press: { name: "Check", does: "check" },
    };
  if (check?.some(({ good }) => !good))
    return { step: 2, text: "Almost. Change this, hold the cube the same way, and check again:", press: again };
  return {
    step: 3,
    text: "The camera is set up. Scramble the cube, then come back to the timer. Hold the spacebar until the time turns green, let go, solve, and press it again to stop. Your steps show up under the time. Check again if you move the camera.",
    press: again,
  };
}

function CameraList({ cameras, cameraId, check, onChoose }: CameraGuideProps) {
  if (cameras.length === 0) return null;
  const known = cameras.some(({ id }) => id === cameraId);
  return (
    <label className="cm-guide-camera">
      Camera{" "}
      <select
        value={known ? cameraId! : ""}
        disabled={check === "looking"}
        onChange={(e) => {
          const picked = cameras.find(({ id }) => id === e.currentTarget.value);
          if (picked) onChoose(picked);
        }}
      >
        {!known && (
          <option value="" disabled>
            Choose a camera
          </option>
        )}
        {cameras.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CameraGuide(props: CameraGuideProps) {
  const { problem, stream, camera, timing, check, note } = props;
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  const { step, text, press } = tell(props);
  const fixes = Array.isArray(check) && step === 2 ? check.filter(({ good }) => !good) : [];
  const slow = timing !== null && timing !== "timing" && !timing.keepsUp ? timing.text : null;
  return (
    <div
      className="cm-dialog cm-dialog-hands cm-dialog-guide"
      role="dialog"
      aria-modal="true"
      aria-label="Set up camera"
    >
      <SetupTabs open="camera" onOther={props.onHands} />
      {problem !== null ? (
        <p>
          Solves can't be read here: {problem} Try Chrome, Edge or Brave on a computer. The timer still works without
          it.
        </p>
      ) : (
        <>
          <CameraList {...props} />
          <PhoneSteps pairing={props.phone} />
          <ol className="cm-guide-steps">
            {STEPS.map((name, i) => (
              <li key={name} aria-current={i === step ? "step" : undefined} data-done={i < step || undefined}>
                {i + 1}. {name}
              </li>
            ))}
          </ol>
          {stream && (
            <div className="cm-hands-picture" data-upright={isUpright(camera) || undefined}>
              <video ref={video} autoPlay muted playsInline />
              {step === 2 && <div className="cm-guide-box" aria-hidden="true" />}
            </div>
          )}
          <p role="status">{text}</p>
          {fixes.length > 0 && (
            <ul className="cm-check" aria-label="To fix">
              {fixes.map((fix) => (
                <li key={fix.text}>{fix.text}</li>
              ))}
            </ul>
          )}
          {slow && fixes.length === 0 && <p>{slow}</p>}
          {note && <p>{note}</p>}
        </>
      )}
      <div className="cm-buttons">
        <input type="button" value="OK" onClick={props.onClose} />
        {problem === null && press && (
          <input
            type="button"
            value={press.name}
            disabled={check === "looking"}
            onClick={press.does === "camera" ? props.onCamera : props.onCheck}
          />
        )}
      </div>
    </div>
  );
}
