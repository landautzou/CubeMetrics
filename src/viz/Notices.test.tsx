import { act, render, screen } from "@testing-library/react";
import { Notices } from "./Notices";

describe("Notices", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("lets go of a notice after three minutes, but not of one about something that was not saved", () => {
    const onDismiss = vi.fn<(id: number) => void>();
    const first = { id: 1, text: "Settings imported.", keep: false };
    const lost = { id: 2, text: "The solve was not saved.", keep: true };
    const show = (notices: (typeof first)[]) => <Notices notices={notices} style={undefined} onDismiss={onDismiss} />;
    const { rerender } = render(show([first, lost]));
    act(() => void vi.advanceTimersByTime(100_000));
    rerender(show([{ id: 3, text: "Later.", keep: false }, first, lost]));
    act(() => void vi.advanceTimersByTime(79_000));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(2_000));
    expect(onDismiss.mock.calls).toEqual([[1]]);
    act(() => void vi.advanceTimersByTime(600_000));
    expect(onDismiss.mock.calls).toEqual([[1], [3]]);
    expect(screen.getByText("The solve was not saved.")).toBeInTheDocument();
  });
});
