import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import type { SeenNow } from "../hands/live";
import type { Learned, LearnStep } from "../hands/learn";
import { moveZone, SIDES, smallSize, type PictureSize, type Side, type Zone, type Zones } from "../hands/places";
import { SetupTabs } from "./SetupTabs";

const STEP: Partial<Record<string, [number, number]>> = {
  ArrowLeft: [-2, 0],
  ArrowRight: [2, 0],
  ArrowUp: [0, -2],
  ArrowDown: [0, 2],
};
const CUBE = { still: "lying still", solved: "looks solved, so scramble it", away: "not lying still" };
const percent = (part: number, whole: number) => `${(100 * part) / whole}%`;

function ZoneBox(props: { side: Side; zone: Zone; size: PictureSize; resting: boolean; onMove: (zone: Zone) => void }) {
  const { side, zone, size, onMove } = props;
  const held = useRef<{ x: number; y: number; zone: Zone } | null>(null);
  const drag = (e: PointerEvent<HTMLElement>) => {
    if (!held.current) return;
    const { width, height } = e.currentTarget.parentElement!.getBoundingClientRect();
    const dx = ((e.clientX - held.current.x) / width) * size.width;
    const dy = ((e.clientY - held.current.y) / height) * size.height;
    onMove(moveZone(zone, held.current.zone.x + dx, held.current.zone.y + dy, size));
  };
  const nudge = (e: KeyboardEvent) => {
    const by = STEP[e.key];
    if (!by) return;
    e.preventDefault();
    onMove(moveZone(zone, zone.x + by[0], zone.y + by[1], size));
  };
  return (
    <button
      type="button"
      className="cm-wrist-box"
      aria-label={`${side} wrist box`}
      data-resting={props.resting || undefined}
      style={{
        left: percent(zone.x, size.width),
        top: percent(zone.y, size.height),
        width: percent(zone.width, size.width),
        height: percent(zone.height, size.height),
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        held.current = { x: e.clientX, y: e.clientY, zone };
      }}
      onPointerMove={drag}
      onPointerUp={() => (held.current = null)}
      onPointerCancel={() => (held.current = null)}
      onKeyDown={nudge}
    >
      {side}
    </button>
  );
}

function told(lesson: LearnStep | Learned | null): string {
  if (lesson === null)
    return "Put the scrambled cube down and rest both wrists. Drag each box onto a wrist, then press Learn.";
  if ("step" in lesson) {
    const count = `${lesson.round} of ${lesson.rounds}`;
    return lesson.step === "rest"
      ? `${count}: rest both wrists beside the cube and keep still.`
      : `${count}: lift both hands right off the desk.`;
  }
  return lesson.ok
    ? "It worked. Close this, rest both wrists for half a second, and green bars show it is ready. If they don't show, come back and press Learn again."
    : `It didn't work. ${lesson.problems.join(" ")}`;
}

export function HandsSetup(props: {
  stream: MediaStream | null;
  upright: boolean;
  zones: Zones;
  lesson: LearnStep | Learned | null;
  seen: SeenNow | null;
  onZones: (zones: Zones) => void;
  onLearn: () => void;
  onTurnOn: (() => void) | null;
  onCamera: () => void;
  onClose: () => void;
}) {
  const { stream, upright, zones, lesson, seen } = props;
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  const learning = lesson !== null && "step" in lesson;
  return (
    <div className="cm-dialog cm-dialog-hands" role="dialog" aria-modal="true" aria-label="Hands-free setup">
      <SetupTabs open="hands" onOther={props.onCamera} />
      {stream ? (
        <div className="cm-hands-picture" data-upright={upright || undefined}>
          <video ref={video} autoPlay muted playsInline />
          {SIDES.map((side) => (
            <ZoneBox
              key={side}
              side={side}
              zone={zones[side]}
              size={smallSize(upright)}
              resting={seen?.[side] ?? false}
              onMove={(z) => props.onZones({ ...zones, [side]: z })}
            />
          ))}
        </div>
      ) : (
        <p>Turn the camera on, and wait until solve analysis has its files.</p>
      )}
      {stream && (
        <p className={learning ? "cm-hands-step" : undefined} role="status">
          {told(lesson)}
        </p>
      )}
      {stream && seen && (
        <ul className="cm-hands-now" aria-label="What it sees now">
          <li data-ok={seen.left || undefined}>Left wrist: {seen.left ? "resting" : "not resting"}</li>
          <li data-ok={seen.right || undefined}>Right wrist: {seen.right ? "resting" : "not resting"}</li>
          <li data-ok={seen.cube === "still" || undefined}>Cube: {CUBE[seen.cube]}</li>
        </ul>
      )}
      {props.onTurnOn && <p>The hands-free timer is off.</p>}
      <div className="cm-buttons">
        <input type="button" value="OK" onClick={props.onClose} />
        <input type="button" value="Learn" disabled={!stream || learning} onClick={props.onLearn} />
        {props.onTurnOn && <input type="button" value="Turn on" onClick={props.onTurnOn} />}
      </div>
    </div>
  );
}
