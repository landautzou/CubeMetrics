import css from "./app.css?raw";
import { lookOf } from "../settings/look";
import { DEFAULTS } from "../settings/settings";

const components = import.meta.glob<string>("../viz/*.tsx", { query: "?raw", import: "default", eager: true });
const SET_ON_ELEMENTS = ["--timer-size", "--done", "--at"];

describe("app.css and the components", () => {
  it("use only variables that app.css, the look or an element sets", () => {
    const { vars } = lookOf(DEFAULTS, { dark: false, picture: false, live: false });
    const names = (text: string, pattern: RegExp) => new Set([...text.matchAll(pattern)].map((match) => match[1]!));
    const used = names([css, ...Object.values(components)].join("\n"), /var\((--[\w-]+)\)/g);
    const here = names(css, /^\s*(--[\w-]+):/gm);
    expect(used.size).toBeGreaterThan(20);
    expect([...used].filter((name) => !here.has(name) && !(name in vars) && !SET_ON_ELEMENTS.includes(name))).toEqual(
      [],
    );
  });
});
