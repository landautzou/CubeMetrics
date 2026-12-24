import { useEffect, useRef } from "react";
import type { CubeView } from "../cube/view";

export type ShowCube = (host: HTMLElement) => CubeView;

const ANIMATE_UP_TO = 12;

const continues = (shown: readonly string[], moves: readonly string[]) =>
  moves.length > shown.length &&
  moves.length - shown.length <= ANIMATE_UP_TO &&
  shown.every((move, i) => moves[i] === move);

export function Cube3D(props: { show: ShowCube; setup: string; moves: readonly string[]; label: string }) {
  const { show, setup, moves } = props;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<CubeView | null>(null);
  const shown = useRef<{ setup: string; moves: readonly string[] } | null>(null);

  useEffect(() => {
    const made = show(host.current!);
    view.current = made;
    return () => {
      made.stop();
      view.current = null;
      shown.current = null;
    };
  }, [show]);

  useEffect(() => {
    const cube = view.current;
    if (!cube) return;
    const before = shown.current;
    if (before && before.setup === setup && continues(before.moves, moves)) {
      for (const move of moves.slice(before.moves.length)) cube.turn(move);
    } else if (!before || before.setup !== setup || before.moves.join(" ") !== moves.join(" ")) {
      cube.jump([setup, ...moves].filter(Boolean).join(" "));
    }
    shown.current = { setup, moves: [...moves] };
  }, [show, setup, moves]);

  return <div className={"cm-cube3d"} ref={host} role="img" aria-label={props.label} />;
}
