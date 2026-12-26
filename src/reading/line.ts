import { BATCH, BEHIND } from "./gate";

export const CATCH_UP = 9 * BATCH;
const AHEAD = 4 * BATCH;

interface Item<T> {
  frame: T;
  landing: boolean;
  passed: boolean;
}

const FINISH = Symbol("finish");

export function createLine<T>() {
  const items: (Item<T> | typeof FINISH)[] = [];
  const untilFinish = () => {
    const finish = items.indexOf(FINISH);
    return items.slice(0, finish < 0 ? items.length : finish) as Item<T>[];
  };
  return {
    push: (frame: T, landing = false) => void items.push({ frame, landing, passed: false }),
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
      const taken = items.splice(0, Math.min(CATCH_UP, finish < 0 ? whole : finish)) as Item<T>[];
      return taken.map(({ frame }) => frame);
    },
    ahead(): { look: T[]; passed: T[] } | null {
      const frames = untilFinish();
      const landed = frames.findIndex(({ landing, passed }) => landing && !passed);
      if (frames.length < BEHIND || landed < 0) return null;
      const unseen = frames.map(({ passed }) => passed).lastIndexOf(true) + 1;
      const from = Math.max(unseen, landed - BATCH);
      const look = frames.slice(from, from + AHEAD);
      if (look.length < BATCH) return null;
      const passed = frames.slice(unseen, from);
      for (const item of [...passed, ...look]) item.passed = true;
      return { look: look.map(({ frame }) => frame), passed: passed.map(({ frame }) => frame) };
    },
  };
}
