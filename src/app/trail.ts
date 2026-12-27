export interface Trail<T> {
  items: readonly T[];
  at: number;
}

const LONGEST = 50;

export const startTrail = <T>(...items: readonly T[]): Trail<T> => ({ items, at: items.length - 1 });

export const goOn = <T>({ items }: Trail<T>, next: T): Trail<T> => startTrail(...[...items, next].slice(-LONGEST));

export const step = <T>({ items, at }: Trail<T>, by: 1 | -1): Trail<T> | null =>
  at + by in items ? { items, at: at + by } : null;

export const here = <T>({ items, at }: Trail<T>): T | null => items[at] ?? null;
