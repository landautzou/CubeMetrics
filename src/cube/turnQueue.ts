export const MOVE_MS = 120;

export function createTurnQueue(ports: {
  apply: (move: string) => void;
  skip: (moves: string[]) => void;
  wait: (ms: number, then: () => void) => () => void;
  maxBehind: number;
}) {
  const waiting: string[] = [];
  let cancel: (() => void) | null = null;

  const next = () => {
    cancel = null;
    const move = waiting.shift();
    if (move === undefined) return;
    ports.apply(move);
    cancel = ports.wait(MOVE_MS, next);
  };

  return {
    push(move: string) {
      waiting.push(move);
      if (waiting.length > ports.maxBehind) ports.skip(waiting.splice(0, waiting.length - ports.maxBehind));
      if (!cancel) next();
    },
    clear() {
      waiting.length = 0;
      cancel?.();
      cancel = null;
    },
  };
}
