import { useCallback, useRef, useState } from "react";
import type { Notice } from "../viz/Notices";

export function useNotices(initial: string[]) {
  const lastId = useRef(initial.length);
  const [shown, setShown] = useState<Notice[]>(() => initial.map((text, i) => ({ id: i + 1, text })));
  const notify = useCallback(
    (text: string) =>
      setShown((list) => (list.some((n) => n.text === text) ? list : [...list, { id: ++lastId.current, text }])),
    [],
  );
  const dismiss = useCallback((id: number) => setShown((list) => list.filter((n) => n.id !== id)), []);
  return { shown, notify, dismiss };
}
