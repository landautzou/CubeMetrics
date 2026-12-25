import { useEffect, useRef } from "react";
import type { ReplayView, Shades } from "../cube/view";

export type ShowReplay = (host: HTMLElement) => ReplayView;

export function ReplayCube(props: {
  show: ShowReplay;
  setup: string;
  turns: readonly string[];
  shades: Shades;
  at: number;
  turnedBack: number;
}) {
  const { show, setup, turns, shades, at, turnedBack } = props;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<ReplayView | null>(null);

  useEffect(() => {
    const made = show(host.current!);
    view.current = made;
    return () => {
      made.stop();
      view.current = null;
    };
  }, [show]);

  useEffect(() => view.current?.load(setup, turns), [show, setup, turns]);
  useEffect(() => view.current?.shade(shades), [show, shades]);
  useEffect(() => view.current?.at(at), [show, setup, turns, at]);
  useEffect(() => {
    if (turnedBack > 0) view.current?.turnBack();
  }, [turnedBack]);

  return <div className="cm-cube3d" ref={host} role="img" aria-label="Solve cube" />;
}
