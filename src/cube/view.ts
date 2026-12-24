export interface CubeView {
  jump: (alg: string) => void;
  turn: (move: string) => void;
  stop: () => void;
}

export interface ReplayView {
  load: (setup: string, turns: readonly string[]) => void;
  at: (turn: number) => void;
  turnBack: () => void;
  stop: () => void;
}
