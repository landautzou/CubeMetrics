import css from "./app.css?raw";
import { lookOf } from "../settings/look";
import { DEFAULTS } from "../settings/settings";

const SET_ON_ELEMENTS = ["--timer-size", "--done", "--at"];

describe("app.css", () => {
  it("uses only variables that it, the look or an element sets", () => {
    const { vars } = lookOf(DEFAULTS, { dark: false, picture: false, live: false });
    const names = (pattern: RegExp) => new Set([...css.matchAll(pattern)].map((match) => match[1]!));
    const used = names(/var\((--[\w-]+)\)/g);
    const here = names(/^\s*(--[\w-]+):/gm);
    expect(used.size).toBeGreaterThan(20);
    expect([...used].filter((name) => !here.has(name) && !(name in vars) && !SET_ON_ELEMENTS.includes(name))).toEqual(
      [],
    );
  });
});
