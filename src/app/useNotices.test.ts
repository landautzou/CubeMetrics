import { act, renderHook } from "@testing-library/react";
import { useNotices } from "./useNotices";

const texts = (list: { text: string }[]) => list.map((notice) => notice.text);

describe("useNotices", () => {
  const start = (initial: string[] = []) => renderHook(() => useNotices(initial)).result;

  it("shows the newest first and lets a fourth push the oldest out for good", () => {
    const notices = start();
    act(() => ["one", "two", "three", "four"].forEach((text) => notices.current.notify(text)));
    expect(texts(notices.current.shown)).toEqual(["four", "three", "two"]);
    act(() => notices.current.dismiss(notices.current.shown[0]!.id));
    expect(texts(notices.current.shown)).toEqual(["three", "two"]);
  });

  it("does not repeat a notice that is still shown", () => {
    const notices = start();
    act(() => ["one", "two", "one"].forEach((text) => notices.current.notify(text)));
    expect(texts(notices.current.shown)).toEqual(["two", "one"]);
  });

  it("keeps a warning about unsaved work while others come and go", () => {
    const notices = start();
    act(() => notices.current.notify("not saved", { keep: true }));
    act(() => ["one", "two", "three", "four"].forEach((text) => notices.current.notify(text)));
    expect(texts(notices.current.shown)).toEqual(["four", "three", "not saved"]);
  });

  it("makes a fourth warning about unsaved work wait for a place instead of losing one", () => {
    const notices = start();
    act(() => ["a", "b", "c", "d"].forEach((text) => notices.current.notify(text, { keep: true })));
    expect(texts(notices.current.shown)).toEqual(["d", "c", "b"]);
    act(() => notices.current.notify("small"));
    expect(texts(notices.current.shown)).toEqual(["d", "c", "b"]);
    act(() => notices.current.dismiss(notices.current.shown[1]!.id));
    expect(texts(notices.current.shown)).toEqual(["d", "b", "a"]);
  });

  it("keeps what went wrong at startup", () => {
    const notices = start(["no database"]);
    act(() => ["one", "two", "three"].forEach((text) => notices.current.notify(text)));
    expect(texts(notices.current.shown)).toEqual(["three", "two", "no database"]);
  });
});
