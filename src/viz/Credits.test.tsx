import { fireEvent, render, screen, within } from "@testing-library/react";
import { Credits } from "./Credits";

describe("Credits", () => {
  it("names each borrowed work with its licence and a link, and links to CubeMetrics' own source", () => {
    const onClose = vi.fn<() => void>();
    render(<Credits onClose={onClose} />);
    const dialog = screen.getByRole("dialog", { name: "Credits" });
    const row = (name: string) => within(dialog).getByRole("link", { name }).closest("tr")!;
    for (const [name, licence] of [
      ["csTimer", "GPL-3.0"],
      ["DSEG", "SIL Open Font License 1.1"],
      ["Schibsted Grotesk", "SIL Open Font License 1.1"],
      ["Atkinson Hyperlegible", "SIL Open Font License 1.1"],
      ["Zilla Slab", "SIL Open Font License 1.1"],
      ["Overpass Mono", "SIL Open Font License 1.1"],
      ["IcoMoon Free", "CC BY 4.0"],
      ["cubing.js", "MPL-2.0"],
      ["cubevision", "Apache-2.0"],
      ["ONNX Runtime", "MIT"],
      ["React", "MIT"],
    ] as const)
      expect(row(name)).toHaveTextContent(licence);
    expect(within(dialog).getByRole("link", { name: "source code" })).toHaveAttribute(
      "href",
      "https://github.com/landautzou/CubeMetrics",
    );
    expect(dialog).toHaveTextContent("GPL-3.0");
    fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
