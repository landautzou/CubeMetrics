import { BATCH } from "./gate";

export const CATCH_UP = 24;

const FINISH = Symbol("finish");

export function createLine<T>() {
  const items: (T | typeof FINISH)[] = [];
  return {
    push: (frame: T) => void items.push(frame),
    finish: () => void items.push(FINISH),
    waiting: () => items.filter((item) => item !== FINISH).length,
    next(): T[] | "finished" | null {
      const finish = items.indexOf(FINISH);
      if (finish === 0) {
        items.shift();
        return "finished";
      }
      if (finish < 0 && items.length < BATCH) return null;
      return items.splice(0, Math.min(CATCH_UP, finish < 0 ? items.length : finish)) as T[];
    },
  };
}
