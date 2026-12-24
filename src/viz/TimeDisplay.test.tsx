import { render } from "@testing-library/react";
import { TimeText } from "./TimeDisplay";

const show = (text: string, small = true) => render(<TimeText text={text} small={small} />).container;
const part = (root: Element, name: string) => root.querySelector(`.${name}`)?.textContent ?? null;

describe("TimeText", () => {
  it.each(["12.34", "12.34+", "1:02.34+", "+2", "7", "DNF", "DNF(12.34)", "0"])("reads as %s", (text) => {
    expect(show(text)).toHaveTextContent(text);
    expect(show(text, false).textContent).toBe(text);
  });

  it("sets a plus apart from the digits, whichever side it is on", () => {
    expect([part(show("12.34+"), "cm-plus"), part(show("+2"), "cm-plus"), part(show("12.34"), "cm-plus")]).toEqual([
      "+",
      "+",
      null,
    ]);
    expect(part(show("12.34+"), "cm-adp")).toBe("34");
  });

  it("sets DNF apart, as the lcd digits have no letters", () => {
    expect(part(show("DNF"), "cm-dnf")).toBe("DNF");
    expect(part(show("DNF(12.34)"), "cm-dnf")).toBe("DNF");
    expect(part(show("ao5: DNF"), "cm-dnf")).toBe("DNF");
  });
});
