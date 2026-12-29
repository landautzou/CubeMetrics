export interface GlassScene {
  picture: string;
  dim: number;
  ground: string;
  board: string;
  tint: number;
}

export interface Glass {
  paint: (scene: GlassScene) => void;
  release: () => void;
}

const PANES = ":scope > .cm-board:not(.cm-menu)";
const FINEST = 2;
const FROST_SHARE = 0.25;
const FROST_BLUR = 7;

const CORNERS = `
attribute vec2 a_corner;
varying vec2 v_place;
void main() {
  gl_Position = vec4(a_corner * 2.0 - 1.0, 0, 1);
  v_place = vec2(a_corner.x, 1.0 - a_corner.y);
}`;

const LIQUID = `
precision highp float;
uniform sampler2D u_picture;
uniform vec2 u_page;
uniform vec2 u_corner;
uniform vec2 u_size;
uniform float u_round;
uniform float u_blur;
uniform float u_tint;
uniform vec3 u_board;
varying vec2 v_place;

float outside(vec2 at) {
  vec2 past = abs(at - u_size * 0.5) - (u_size * 0.5 - u_round);
  return length(max(past, 0.0)) + min(max(past.x, past.y), 0.0) - u_round;
}

void main() {
  vec2 at = v_place * u_size;
  float edge = outside(at);
  float depth = max(-edge, 0.0);
  vec2 away = vec2(
    outside(at + vec2(1.0, 0.0)) - outside(at - vec2(1.0, 0.0)),
    outside(at + vec2(0.0, 1.0)) - outside(at - vec2(0.0, 1.0))
  );
  away = length(away) > 0.0 ? normalize(away) : vec2(0.0);

  float rim = exp(-depth * 0.35);
  float lens = exp(-depth * 0.075);
  vec2 bent = away * (rim * 34.0 + lens * 46.0);
  bent += vec2(-away.y, away.x) * sin(depth * 0.4) * rim * 6.0;
  vec2 seen = (u_corner + at - bent) / u_page;

  float spread = mix(u_blur, 1.2, lens);
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (float x = -5.0; x <= 5.0; x += 1.0) {
    for (float y = -5.0; y <= 5.0; y += 1.0) {
      float far = length(vec2(x, y));
      if (far > 5.0) continue;
      float weight = exp(-far * far / 9.0);
      sum += texture2D(u_picture, seen + vec2(x, y) * spread / u_page) * weight;
      total += weight;
    }
  }
  vec3 colour = sum.rgb / total;

  colour = mix(colour, u_board, u_tint * (1.0 - 0.75 * lens));
  float light = dot(away, normalize(vec2(-0.6, -1.0)));
  float line = exp(-depth * depth * 0.55);
  colour += line * (max(light, 0.0) * 0.55 + max(-light, 0.0) * 0.28);
  colour -= exp(-depth * 0.16) * 0.05;
  gl_FragColor = vec4(clamp(colour, 0.0, 1.0), 1.0 - smoothstep(-1.0, 0.5, edge));
}`;

const hidden = (element: Element) => getComputedStyle(element).visibility === "hidden";
const channels = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255);

function linked(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  const sources = [
    [gl.VERTEX_SHADER, CORNERS],
    [gl.FRAGMENT_SHADER, LIQUID],
  ] as const;
  for (const [kind, source] of sources) {
    const shader = gl.createShader(kind);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

async function loaded(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function pageOf(image: HTMLImageElement, { ground, dim }: GlassScene, width: number, height: number) {
  const page = document.createElement("canvas");
  page.width = Math.max(1, Math.round(width));
  page.height = Math.max(1, Math.round(height));
  const pen = page.getContext("2d");
  if (!pen) return null;
  pen.fillStyle = ground;
  pen.fillRect(0, 0, page.width, page.height);
  const scale = Math.max(page.width / image.naturalWidth, page.height / image.naturalHeight);
  const [w, h] = [image.naturalWidth * scale, image.naturalHeight * scale];
  pen.drawImage(image, (page.width - w) / 2, (page.height - h) / 2, w, h);
  pen.globalAlpha = dim / 100;
  pen.fillRect(0, 0, page.width, page.height);
  return page;
}

function frostOf(page: HTMLCanvasElement): Promise<Blob | null> {
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(page.width * FROST_SHARE));
  small.height = Math.max(1, Math.round(page.height * FROST_SHARE));
  const pen = small.getContext("2d");
  if (!pen) return Promise.resolve(null);
  pen.filter = `blur(${FROST_BLUR}px)`;
  const over = 2 * FROST_BLUR;
  pen.drawImage(page, -over, -over, small.width + 2 * over, small.height + 2 * over);
  return new Promise((resolve) => small.toBlob(resolve));
}

export function createGlass(canvas: HTMLCanvasElement, onReady: (ready: boolean) => void): Glass | null {
  const root = canvas.parentElement;
  const gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: true });
  const program = gl && linked(gl);
  if (!root || !gl || !program) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "a_corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const)
    gl.texParameteri(gl.TEXTURE_2D, name, value);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [page, place, size, round] = ["u_page", "u_corner", "u_size", "u_round"].map(uniform);
  const [blur, tint, board] = ["u_blur", "u_tint", "u_board"].map(uniform);

  let scene: GlassScene | null = null;
  let picture: { url: string; image: HTMLImageElement } | null = null;
  let painted = "";
  let frost: string | null = null;
  let waiting = 0;
  let released = false;

  const freeFrost = () => {
    if (frost) URL.revokeObjectURL(frost);
    frost = null;
  };
  const layPicture = (area: DOMRect) => {
    if (!scene || !picture) return;
    const wanted = [scene.picture, scene.dim, scene.ground, area.width, area.height].join(" ");
    if (wanted === painted) return;
    const behind = pageOf(picture.image, scene, area.width, area.height);
    if (!behind) return;
    painted = wanted;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, behind);
    void frostOf(behind).then((blob) => {
      if (!blob || released || painted !== wanted) return;
      freeFrost();
      frost = URL.createObjectURL(blob);
      root.style.setProperty("--frost", `url("${frost}")`);
    });
  };
  const draw = () => {
    waiting = 0;
    if (released || !scene || picture?.url !== scene.picture) return;
    const area = root.getBoundingClientRect();
    if (area.width === 0 || area.height === 0) return;
    const fine = Math.min(FINEST, window.devicePixelRatio);
    canvas.width = Math.round(area.width * fine);
    canvas.height = Math.round(area.height * fine);
    gl.clear(gl.COLOR_BUFFER_BIT);
    layPicture(area);
    gl.uniform2f(page!, area.width, area.height);
    gl.uniform1f(blur!, 6);
    gl.uniform1f(tint!, scene.tint);
    gl.uniform3fv(board!, channels(scene.board));
    const allCleared = hidden(canvas);
    for (const pane of root.querySelectorAll(PANES)) {
      if (hidden(pane) && !allCleared) continue;
      const box = pane.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const [x, y] = [box.left - area.left, box.top - area.top];
      gl.viewport(x * fine, canvas.height - (y + box.height) * fine, box.width * fine, box.height * fine);
      gl.uniform2f(place!, x, y);
      gl.uniform2f(size!, box.width, box.height);
      gl.uniform1f(round!, parseFloat(getComputedStyle(pane).borderTopLeftRadius) || 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    onReady(true);
  };
  const soon = () => {
    if (waiting === 0) waiting = requestAnimationFrame(draw);
  };

  const sizes = new ResizeObserver(soon);
  const watchPanes = () => {
    sizes.disconnect();
    for (const pane of [root, ...root.querySelectorAll(PANES)]) sizes.observe(pane);
  };
  const panes = new MutationObserver(watchPanes);
  panes.observe(root, { childList: true });
  watchPanes();
  const lost = () => onReady(false);
  canvas.addEventListener("webglcontextlost", lost);

  return {
    paint: (next) => {
      scene = next;
      if (picture?.url === next.picture) return soon();
      loaded(next.picture).then(
        (image) => {
          if (scene?.picture !== next.picture) return;
          picture = { url: next.picture, image };
          soon();
        },
        () => onReady(false),
      );
    },
    release: () => {
      released = true;
      cancelAnimationFrame(waiting);
      sizes.disconnect();
      panes.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      root.style.removeProperty("--frost");
      freeFrost();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
