export interface CubeView {
  jump: (alg: string) => void;
  turn: (move: string) => void;
  play: (setup: string, alg: string) => void;
  stop: () => void;
}
