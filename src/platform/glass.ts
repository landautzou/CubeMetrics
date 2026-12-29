export interface GlassScene {
  picture: string;
  frost: number;
  bend: number;
}

export interface Glass {
  paint: (scene: GlassScene) => void;
  release: () => void;
}

export interface Rgba {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

const PANES = ".cm-board:not(.cm-top), .cm-scramble-bar, .cm-burger, .cm-splits, .cm-dialog";
const OVER_THE_PAGE = ".cm-menu, .cm-notice, .cm-dialog";
const CLOCK = ".cm-timer-area";
const SVG = "http://www.w3.org/2000/svg";
const RIM = 30;
const MOST_PIXELS = 160_000;
const SPLIT_COLOURS_UNDER = 40_000;
const COLOUR_SPLIT = [1, 0.96, 0.92];
const MOST_BENT = 190;
const OVER_BLUR = 7;
const SAMPLE_WIDTH = 160;
const BRIGHTEST = 0.34;
const SHADES = { least: 0.08, most: 0.66 };

export function bendMap(width: number, height: number, round: number, share = 1): Rgba {
  const [w, h] = [width, height].map((side) => Math.max(1, Math.round(side * share))) as [number, number];
  const r = Math.min(round, width / 2, height / 2);
  const rim = Math.min(RIM, width / 2, height / 2);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const cx = ((x + 0.5) / w - 0.5) * width;
      const cy = ((y + 0.5) / h - 0.5) * height;
      const [qx, qy] = [Math.abs(cx) - (width / 2 - r), Math.abs(cy) - (height / 2 - r)];
      const [ox, oy] = [Math.max(qx, 0), Math.max(qy, 0)];
      const far = Math.hypot(ox, oy);
      const depth = Math.max(0, r - far - Math.min(Math.max(qx, qy), 0));
      const away =
        far > 0
          ? [(ox / far) * Math.sign(cx), (oy / far) * Math.sign(cy)]
          : qx > qy
            ? [Math.sign(cx), 0]
            : [0, Math.sign(cy)];
      const near = 1 - Math.min(1, depth / rim);
      const bent = 0.8 * (1 - Math.sqrt(1 - near * near)) + 0.2 * Math.exp(-depth * 0.15) * near;
      data[i] = 127.5 - 127.5 * away[0]! * bent;
      data[i + 1] = 127.5 - 127.5 * away[1]! * bent;
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

export function shadeFor({ data }: Pick<Rgba, "data">): number {
  const lights: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
    lights.push(Math.max(0.2126 * r + 0.7152 * g + 0.0722 * b, 0.8 * r, 0.85 * g) / 255);
  }
  lights.sort((a, b) => a - b);
  const bright = lights[Math.floor(lights.length * 0.98)] ?? 1;
  return Math.min(SHADES.most, Math.max(SHADES.least, 1 - BRIGHTEST / Math.max(bright, 0.01)));
}

function urlOf({ width, height, data }: Rgba): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.putImageData(new ImageData(data, width, height), 0, 0);
  return canvas.toDataURL();
}

const onlyChannel = (kept: number) =>
  [0, 1, 2].map((row) => [0, 1, 2, 3, 4].map((col) => Number(row === kept && col === kept)).join(" ")).join(" ") +
  " 0 0 0 1 0";

const bend = (share: number, result: string) =>
  `<feDisplacementMap data-share="${share}" in="soft" in2="map" xChannelSelector="R" yChannelSelector="G" result="${result}"/>`;

const splitBend = () =>
  COLOUR_SPLIT.map(
    (share, i) =>
      `${bend(share, `bent${i}`)}<feColorMatrix in="bent${i}" values="${onlyChannel(i)}" result="colour${i}"/>`,
  ).join("") +
  `<feBlend in="colour0" in2="colour1" mode="screen" result="two"/><feBlend in="two" in2="colour2" mode="screen" result="bent"/>`;

function lensOf(id: string, width: number, height: number, round: number): SVGFilterElement {
  const lens = document.createElementNS(SVG, "filter");
  const share = Math.min(1, Math.sqrt(MOST_PIXELS / (width * height)));
  for (const [name, value] of Object.entries({
    id,
    filterUnits: "userSpaceOnUse",
    primitiveUnits: "userSpaceOnUse",
    x: 0,
    y: 0,
    width,
    height,
    "color-interpolation-filters": "sRGB",
  }))
    lens.setAttribute(name, String(value));
  lens.innerHTML =
    `<feGaussianBlur in="SourceGraphic" stdDeviation="1" result="soft"/>` +
    `<feImage href="${urlOf(bendMap(width, height, round, share))}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="map"/>` +
    (width * height < SPLIT_COLOURS_UNDER ? splitBend() : bend(1, "bent")) +
    `<feColorMatrix in="bent" type="saturate" values="1.25"/>`;
  return lens;
}

const canBend = () => /Chrome\//.test(navigator.userAgent);

interface Pane {
  id: string;
  lens: SVGFilterElement | null;
  shape: string;
}

export function createGlass(root: HTMLElement): Glass {
  const bends = canBend();
  const lenses = document.createElementNS(SVG, "svg");
  lenses.setAttribute("aria-hidden", "true");
  lenses.style.cssText = "position:absolute;width:0;height:0";
  document.body.append(lenses);
  const sample = document.createElement("canvas");
  const pen = sample.getContext("2d", { willReadFrequently: true });
  const panes = new Map<HTMLElement, Pane>();
  let scene: GlassScene | null = null;
  let picture: HTMLImageElement | null = null;
  let made = 0;
  let waiting = 0;
  let released = false;

  const tune = (element: HTMLElement, { lens }: Pane) => {
    if (!scene) return;
    const blur = 0.35 + scene.frost * 0.07 + (element.matches(OVER_THE_PAGE) ? OVER_BLUR : 0);
    if (!lens) return element.style.setProperty("--lens", `blur(${blur + 3}px) saturate(1.25)`);
    lens.querySelector("feGaussianBlur")!.setAttribute("stdDeviation", String(blur));
    for (const step of lens.querySelectorAll<SVGElement>("feDisplacementMap"))
      step.setAttribute("scale", String((scene.bend / 100) * MOST_BENT * Number(step.dataset.share)));
    element.style.setProperty("--lens", `url(#${lens.id})`);
  };
  const shape = (element: HTMLElement, pane: Pane) => {
    const [width, height] = [element.offsetWidth, element.offsetHeight];
    if (width === 0 || height === 0) return;
    const round = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
    const wanted = [width, height, round].join(" ");
    if (pane.shape === wanted) return;
    pane.shape = wanted;
    if (bends) {
      const lens = lensOf(`${pane.id}-${++made}`, width, height, round);
      lenses.append(lens);
      const old = pane.lens;
      pane.lens = lens;
      tune(element, pane);
      old?.remove();
    } else tune(element, pane);
  };

  const layPicture = (area: DOMRect) => {
    if (!picture || !pen || area.width === 0 || area.height === 0) return false;
    sample.width = SAMPLE_WIDTH;
    sample.height = Math.max(1, Math.round((SAMPLE_WIDTH * area.height) / area.width));
    const scale = Math.max(sample.width / picture.naturalWidth, sample.height / picture.naturalHeight);
    const [w, h] = [picture.naturalWidth * scale, picture.naturalHeight * scale];
    pen.drawImage(picture, (sample.width - w) / 2, (sample.height - h) / 2, w, h);
    return true;
  };
  const shadeAt = (box: DOMRect, area: DOMRect) => {
    const scale = SAMPLE_WIDTH / area.width;
    const within = (at: number, most: number) => Math.min(most - 1, Math.max(0, Math.floor(at * scale)));
    const x = within(box.left - area.left, sample.width);
    const y = within(box.top - area.top, sample.height);
    const width = Math.max(1, Math.min(sample.width - x, Math.ceil(box.width * scale)));
    const height = Math.max(1, Math.min(sample.height - y, Math.ceil(box.height * scale)));
    return shadeFor(pen!.getImageData(x, y, width, height)).toFixed(3);
  };
  const shade = () => {
    const area = root.getBoundingClientRect();
    if (!layPicture(area)) return;
    for (const element of panes.keys()) {
      const box = element.getBoundingClientRect();
      if (box.width > 0) element.style.setProperty("--shade", shadeAt(box, area));
    }
    const clock = root.querySelector(CLOCK)?.getBoundingClientRect();
    if (!clock) return;
    const middle = new DOMRect(
      clock.left + clock.width * 0.2,
      clock.top + clock.height * 0.3,
      clock.width * 0.6,
      clock.height * 0.4,
    );
    root.style.setProperty("--clock-shade", shadeAt(middle, area));
    root.style.setProperty("--clock-x", `${clock.left + clock.width / 2 - area.left}px`);
  };

  const update = () => {
    waiting = 0;
    if (released || !scene) return;
    for (const [element, pane] of panes) shape(element, pane);
    shade();
  };
  const soon = () => {
    if (waiting === 0) waiting = requestAnimationFrame(update);
  };
  const sizes = new ResizeObserver(soon);
  const find = () => {
    const found = new Set(root.querySelectorAll<HTMLElement>(PANES));
    for (const [element, pane] of panes) {
      if (found.has(element)) continue;
      sizes.unobserve(element);
      pane.lens?.remove();
      panes.delete(element);
    }
    for (const element of found) {
      if (panes.has(element)) continue;
      panes.set(element, { id: `lens-${++made}`, lens: null, shape: "" });
      sizes.observe(element);
    }
  };
  const changes = new MutationObserver(find);
  changes.observe(root, { childList: true, subtree: true });
  sizes.observe(root);
  find();

  return {
    paint: (next) => {
      const samePicture = scene?.picture === next.picture;
      scene = next;
      for (const [element, pane] of panes) if (pane.shape) tune(element, pane);
      soon();
      if (samePicture) return;
      const image = new Image();
      image.src = next.picture;
      image.decode().then(
        () => {
          if (scene?.picture !== next.picture) return;
          picture = image;
          soon();
        },
        () => {},
      );
    },
    release: () => {
      released = true;
      cancelAnimationFrame(waiting);
      sizes.disconnect();
      changes.disconnect();
      lenses.remove();
      for (const element of panes.keys()) {
        element.style.removeProperty("--lens");
        element.style.removeProperty("--shade");
      }
      root.style.removeProperty("--clock-shade");
      root.style.removeProperty("--clock-x");
    },
  };
}
