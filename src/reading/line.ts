import { BATCH, BEHIND } from "./gate";

export const CATCH_UP = 9 * BATCH;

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
      const whole = items.length < BEHIND ? items.length : items.length - (items.length % BATCH);
      return items.splice(0, Math.min(CATCH_UP, finish < 0 ? whole : finish)) as T[];
    },
  };
}
