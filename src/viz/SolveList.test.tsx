import { fireEvent, render, screen, within } from "@testing-library/react";
import { computeStats, type Solve } from "../stats/stats";
import { DEFAULT_FORMAT } from "../stats/format";
import { SolveList } from "./SolveList";

function list(count: number) {
  const solves = Array.from({ length: count }, (_, i): Solve => ({
    ms: 10_000 + i,
    penalty: "OK",
    scramble: "R",
    date: i,
  }));
  const onOpen = vi.fn<(index: number) => void>();
  const { container } = render(
    <SolveList
      solves={solves}
      rows={computeStats(solves).rows}
      order={solves.map((_, i) => count - 1 - i)}
      pbs={new Set()}
      format={DEFAULT_FORMAT}
      search={null}
      sort={null}
      onSearch={() => {}}
      onSort={() => {}}
      onOpen={onOpen}
    />,
  );
  const box = container.querySelector(".cm-list")!;
  const rows = () => within(screen.getByTestId("solve-list")).queryAllByRole("row");
  const scrollTo = (scrollTop: number) => {
    Object.defineProperties(box, {
      scrollHeight: { value: rows().length * 20, configurable: true },
      clientHeight: { value: 400, configurable: true },
    });
    box.scrollTop = scrollTop;
    fireEvent.scroll(box);
  };
  return { rows, scrollTo, onOpen };
}

describe("SolveList", () => {
  it("draws only the first rows of a long list, and more when scrolled near the end", () => {
    const { rows, scrollTo, onOpen } = list(1000);
    const first = rows().length;
    expect(first).toBeLessThan(400);
    scrollTo(100);
    expect(rows()).toHaveLength(first);
    while (rows().length < 1000) {
      const before = rows().length;
      scrollTo(before * 20 - 400);
      expect(rows().length).toBeGreaterThan(before);
    }
    fireEvent.click(rows().at(-1)!);
    expect(onOpen).toHaveBeenCalledWith(0);
  });

  it("draws every row of a short list", () => {
    expect(list(40).rows()).toHaveLength(40);
  });
});
