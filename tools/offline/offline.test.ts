// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { offline, workerText, type Site } from "./offline";

const HOME = "https://site.test/cube/";
type Net = Record<string, { body: string; headers?: Record<string, string>; status?: number }>;

function fakeCaches() {
  const all = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    const held = all.get(name) ?? new Map<string, Response>();
    all.set(name, held);
    return {
      match: async (url: string) => held.get(url)?.clone(),
      put: async (url: string, response: Response) => void held.set(url, response),
    };
  };
  return {
    all,
    api: {
      open,
      keys: async () => [...all.keys()],
      delete: async (name: string) => all.delete(name),
      match: async (url: string) => {
        for (const held of all.values()) if (held.has(url)) return held.get(url)!.clone();
      },
    },
  };
}

function browser(net: Net) {
  const { all, api } = fakeCaches();
  const asked: string[] = [];
  const state = { online: true, stuck: false };
  const fetch = async (input: string | { url: string }) => {
    const url = typeof input === "string" ? input : input.url;
    asked.push(url.replace(HOME, ""));
    if (state.stuck) return new Promise<Response>(() => {});
    if (!state.online) throw new TypeError("Failed to fetch");
    const found = net[url.replace(HOME, "")];
    return found
      ? new Response(found.body, { status: found.status ?? 200, headers: found.headers ?? {} })
      : new Response("", { status: 404 });
  };
  function start(site: Site) {
    const heard: Record<string, (event: unknown) => void> = {};
    const self = {
      location: { href: `${HOME}offline.js` },
      clients: { claim: async () => {} },
      addEventListener: (type: string, listener: (event: unknown) => void) => (heard[type] = listener),
    };
    new Function("self", "caches", "fetch", workerText(site))(self, api, fetch);
    const life = async (type: "install" | "activate") => {
      let done: Promise<unknown> = Promise.resolve();
      heard[type]!({ waitUntil: (work: Promise<unknown>) => (done = work) });
      await done;
    };
    const get = async (path: string, mode = "cors") => {
      let answer: Promise<Response> | null = null;
      const extra: Promise<unknown>[] = [];
      const url = path.startsWith("https:") ? path : HOME + path;
      heard.fetch!({
        request: { url, method: "GET", mode, headers: new Headers() },
        respondWith: (response: Promise<Response>) => (answer = response),
        waitUntil: (work: Promise<unknown>) => extra.push(work),
      });
      if (answer === null) return null;
      const text = await (await (answer as Promise<Response>)).text();
      await Promise.all(extra);
      return text;
    };
    return { life, get, open: () => get("", "navigate") };
  }
  return { start, state, asked, all };
}

const one: Site = {
  version: "one",
  files: ["assets/app-1.js", "assets/font.woff2", "habits.json", "index.html"],
  large: ["assets/ort-1.wasm"],
};
const two: Site = {
  ...one,
  version: "two",
  files: ["assets/app-2.js", "assets/font.woff2", "habits.json", "index.html"],
};
const firstNet = (): Net => ({
  "": { body: "page 1 assets/app-1.js" },
  "index.html": { body: "page 1 assets/app-1.js" },
  "assets/app-1.js": { body: "app 1" },
  "assets/font.woff2": { body: "font" },
  "assets/ort-1.wasm": { body: "runtime" },
  "habits.json": { body: "habits 1" },
  "models/reader.onnx": { body: "reader 1", headers: { etag: "r1" } },
});
const secondBuild = {
  "": { body: "page 2 assets/app-2.js" },
  "index.html": { body: "page 2 assets/app-2.js" },
  "assets/app-2.js": { body: "app 2" },
};

async function installed(net = firstNet()) {
  const at = browser(net);
  const worker = at.start(one);
  await worker.life("install");
  await worker.life("activate");
  return { ...at, net, worker };
}

describe("the offline copy", () => {
  it("opens the page and its files with no internet, and leaves other sites and unknown files alone", async () => {
    const { state, worker } = await installed();
    state.online = false;
    expect(await worker.open()).toBe("page 1 assets/app-1.js");
    expect(await worker.get("assets/app-1.js")).toBe("app 1");
    expect(await worker.get("habits.json")).toBe("habits 1");
    expect(await worker.get("https://elsewhere.test/a.js")).toBeNull();
    expect(await worker.get("setup-folder.json")).toBeNull();
  });

  it("fetches the large runtime only when it is asked for, then keeps it", async () => {
    const { state, asked, worker } = await installed();
    expect(asked).not.toContain("assets/ort-1.wasm");
    expect(await worker.get("assets/ort-1.wasm")).toBe("runtime");
    state.online = false;
    expect(await worker.get("assets/ort-1.wasm")).toBe("runtime");
  });

  it("shows the newest page while there is internet, and its own when the internet hangs", async () => {
    const { net, state, worker } = await installed();
    Object.assign(net, secondBuild);
    expect(await worker.open()).toBe("page 2 assets/app-2.js");
    net[""] = { body: "broken", status: 503 };
    expect(await worker.open()).toBe("page 1 assets/app-1.js");
    vi.useFakeTimers();
    try {
      state.stuck = true;
      const page = worker.open();
      await vi.advanceTimersByTimeAsync(4_000);
      expect(await page).toBe("page 1 assets/app-1.js");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the old build whole until the new one takes over, and does not fetch unchanged files again", async () => {
    const { net, state, asked, all, worker, start } = await installed();
    await worker.get("assets/ort-1.wasm");
    Object.assign(net, secondBuild);
    asked.length = 0;
    const next = start(two);
    await next.life("install");
    expect(asked).toContain("assets/app-2.js");
    expect(asked).not.toContain("assets/font.woff2");
    expect(asked).not.toContain("assets/ort-1.wasm");
    state.online = false;
    expect(await worker.open()).toBe("page 1 assets/app-1.js");
    expect(await worker.get("assets/app-1.js")).toBe("app 1");
    await next.life("activate");
    expect([...all.keys()]).toEqual(["cubemetrics-site-two"]);
    expect(await next.open()).toBe("page 2 assets/app-2.js");
    expect(await next.get("assets/app-2.js")).toBe("app 2");
    expect(await next.get("assets/ort-1.wasm")).toBe("runtime");
  });

  it("does not install while the site still serves the last build's page, or when a file is missing", async () => {
    const stale = browser({ ...firstNet(), "assets/app-2.js": { body: "app 2" } });
    await expect(stale.start(two).life("install")).rejects.toThrow("another build");
    const { "habits.json": _gone, ...rest } = firstNet();
    await expect(browser(rest).start(one).life("install")).rejects.toThrow("habits.json: 404");
  });

  it("keeps a model it has seen, and takes a newer one when there is one", async () => {
    const { net, state, worker } = await installed();
    expect(await worker.get("models/reader.onnx")).toBe("reader 1");
    state.online = false;
    expect(await worker.get("models/reader.onnx")).toBe("reader 1");
    state.online = true;
    net["models/reader.onnx"] = { body: "reader 2", headers: { etag: "r2" } };
    expect(await worker.get("models/reader.onnx")).toBe("reader 2");
    state.online = false;
    expect(await worker.get("models/reader.onnx")).toBe("reader 2");
  });
});

describe("the build", () => {
  it("lists every built file but the models, with the large ones apart, and changes its version with them", async () => {
    const root = mkdtempSync(join(tmpdir(), "offline-"));
    const write = (path: string, text: string | Uint8Array) => {
      mkdirSync(join(root, path, ".."), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    const site = async (): Promise<Site> => {
      await build({ root, configFile: false, logLevel: "silent", base: "/cube/", plugins: [offline()] });
      const text = readFileSync(join(root, "dist/offline.js"), "utf8");
      return JSON.parse(/^const SITE = (.*);$/m.exec(text)![1]!) as Site;
    };
    try {
      write("index.html", '<!DOCTYPE html><title>app</title><script type="module" src="/main.js"></script>');
      write("main.js", "document.title = 'one';");
      write("public/habits.json", "1");
      write("public/models/reader.onnx", "model");
      write("public/big.bin", new Uint8Array(5_000_001));
      write("public/lake.jpg", "photo");
      const first = await site();
      expect(first.files).toEqual([expect.stringMatching(/^assets\/index-.*\.js$/), "habits.json", "index.html"]);
      expect(first.large).toEqual(["big.bin", "lake.jpg"]);
      expect((await site()).version).toBe(first.version);
      write("public/habits.json", "2");
      expect((await site()).version).not.toBe(first.version);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
