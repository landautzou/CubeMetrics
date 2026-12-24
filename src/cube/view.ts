export interface ReplayView {
  load: (setup: string, turns: readonly string[]) => void;
  at: (turn: number) => void;
  turnBack: () => void;
  stop: () => void;
}
