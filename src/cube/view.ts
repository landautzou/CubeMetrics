export type Shades = ReadonlyMap<string, "next" | "hidden">;

export interface ReplayView {
  load: (setup: string, turns: readonly string[]) => void;
  shade: (shades: Shades) => void;
  at: (turn: number) => void;
  turnBack: () => void;
  stop: () => void;
}
