import { bendMap, createGlass, shadeFor } from "./glass";

const flat = (grey: number, pixels = 10) => ({
  data: new Uint8ClampedArray(Array.from({ length: pixels }, () => [grey, grey, grey, 255]).flat()),
});
const whiteTextOver = (grey: number) => {
  const seen = (grey / 255) * (1 - shadeFor(flat(grey)));
  return 1.05 / (((seen + 0.055) / 1.055) ** 2.4 + 0.05);
};

describe("bendMap", () => {
  const { width, height, data } = bendMap(200, 100, 20);
  const at = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return [data[i]! - 128, data[i + 1]! - 128] as const;
  };

  it("leaves the middle alone and bends every edge towards it, hardest at the rim", () => {
    expect([width, height]).toEqual([200, 100]);
    expect(at(100, 50)).toEqual([0, 0]);
    expect(at(0, 50)[0]).toBeGreaterThan(60);
    expect(at(199, 50)[0]).toBeLessThan(-60);
    expect(at(100, 0)[1]).toBeGreaterThan(60);
    expect(at(100, 99)[1]).toBeLessThan(-60);
    expect(at(0, 50)[0]).toBeGreaterThan(at(10, 50)[0]);
    expect(at(10, 50)[0]).toBeGreaterThan(at(25, 50)[0]);
  });

  it("keeps the same bend when a large piece is drawn smaller", () => {
    const small = bendMap(200, 100, 20, 0.5);
    expect([small.width, small.height]).toEqual([100, 50]);
    const i = (25 * small.width + 2) * 4;
    expect(Math.abs(small.data[i]! - 128 - at(5, 50)[0])).toBeLessThan(12);
  });
});

describe("shadeFor", () => {
  it("darkens a photo only as far as white text needs", () => {
    expect(shadeFor(flat(10))).toBeLessThan(0.1);
    expect(shadeFor(flat(255))).toBeGreaterThan(shadeFor(flat(150)));
    for (const grey of [0, 60, 120, 180, 255]) expect(whiteTextOver(grey), `grey ${grey}`).toBeGreaterThanOrEqual(4.5);
  });

  it("goes by the bright parts, not the average", () => {
    const mixed = { data: new Uint8ClampedArray([...flat(0, 80).data, ...flat(255, 20).data]) };
    expect(shadeFor(mixed)).toBe(shadeFor(flat(255)));
  });
});

describe("createGlass", () => {
  const CHROME = "Mozilla/5.0 AppleWebKit/537.36 Chrome/150.0.0.0 Safari/537.36";
  let frames: (() => void)[] = [];
  const nextFrame = () => frames.splice(0).forEach((frame) => frame());

  beforeEach(() => {
    frames = [];
    vi.stubGlobal("requestAnimationFrame", (frame: () => void) => frames.push(frame));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    vi.stubGlobal("ImageData", class {});
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:,map");
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(60);
    HTMLImageElement.prototype.decode = async () => {};
    document.body.innerHTML = `<div id="page"><header class="cm-top cm-board"><button class="cm-burger"></button></header><aside class="cm-board"></aside></div>`;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
  const lensOn = (selector: string) => find(selector).style.getPropertyValue("--lens");
  const scene = { picture: "photo.jpg", frost: 10, bend: 50 };
  const start = (agent: string) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);
    const glass = createGlass(find("#page"));
    glass.paint(scene);
    nextFrame();
    return glass;
  };
  const scales = () => [...document.querySelectorAll("feDisplacementMap")].map((s) => Number(s.getAttribute("scale")));

  it("gives each piece its own lens, but not the bar the scramble floats in, and takes all of it away again", () => {
    const glass = start(CHROME);
    expect(lensOn(".cm-burger")).toMatch(/^url\(/);
    expect(lensOn("aside")).toMatch(/^url\(/);
    expect(lensOn("aside")).not.toBe(lensOn(".cm-burger"));
    expect(lensOn(".cm-top")).toBe("");
    expect(document.querySelectorAll("filter")).toHaveLength(2);
    glass.release();
    expect(document.querySelectorAll("filter")).toHaveLength(0);
    expect(lensOn("aside")).toBe("");
  });

  it("bends further when asked, without making the lenses again", () => {
    const glass = start(CHROME);
    const [lens, before] = [lensOn("aside"), scales()];
    glass.paint({ ...scene, bend: 100 });
    expect(scales()).toEqual(before.map((scale) => 2 * scale));
    expect(lensOn("aside")).toBe(lens);
    glass.release();
  });

  it("follows the pieces that come and go", async () => {
    const glass = start(CHROME);
    find("#page").insertAdjacentHTML("beforeend", `<div class="cm-dialog"></div>`);
    find("aside").remove();
    await Promise.resolve();
    glass.paint(scene);
    nextFrame();
    expect(lensOn(".cm-dialog")).toMatch(/^url\(/);
    expect(document.querySelectorAll("filter")).toHaveLength(2);
    glass.release();
  });

  it("only blurs in a browser that can't bend the page", () => {
    const glass = start("Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0");
    expect(lensOn("aside")).toMatch(/^blur\(/);
    expect(document.querySelectorAll("filter")).toHaveLength(0);
    glass.release();
  });
});
