import { useCallback, useRef, useState } from "react";
import type { Notice } from "../viz/Notices";

export type Notify = (text: string, options?: { keep?: boolean }) => void;

const MOST = 3;

function inPlace(list: Notice[]): Notice[] {
  const newest = [...list].sort((a, b) => Number(b.keep) - Number(a.keep) || b.id - a.id).slice(0, MOST);
  return newest.sort((a, b) => b.id - a.id);
}

function added(list: Notice[], notice: Notice): Notice[] {
  if (list.some((n) => n.text === notice.text)) return list;
  const all = [...list, notice];
  const places = inPlace(all);
  return all.filter((n) => n.keep || places.includes(n));
}

export function useNotices(initial: string[]) {
  const lastId = useRef(initial.length);
  const [list, setList] = useState<Notice[]>(() => initial.map((text, i) => ({ id: i + 1, text, keep: true })));
  const notify = useCallback<Notify>((text, { keep = false } = {}) => {
    const id = ++lastId.current;
    setList((was) => added(was, { id, text, keep }));
  }, []);
  const dismiss = useCallback((id: number) => setList((was) => was.filter((n) => n.id !== id)), []);
  return { shown: inPlace(list), notify, dismiss };
}
