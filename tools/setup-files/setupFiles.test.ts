// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, createServer, preview, type InlineConfig } from "vite";
import { setupFiles } from "./setupFiles";

let root: string;
let app: string;
let folder: string;
const closing: (() => Promise<void>)[] = [];

const write = (path: string, text: string) => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "setup-files-"));
  app = join(root, "app");
  folder = join(root, "cubemetrics-files");
  write(join(app, "index.html"), "<!DOCTYPE html><title>app</title>");
  write(join(app, "pnpm-workspace.yaml"), "");
  write(join(folder, "reader.onnx"), "folder reader");
  write(join(folder, "detector.onnx"), "folder detector");
  write(join(folder, "habits.json"), '"folder habits"');
  write(join(folder, "jperm.json"), '"folder list"');
  write(join(folder, "private.txt"), "not for serving");
  write(join(root, "secret.txt"), "outside");
});

afterEach(async () => {
  for (const close of closing.splice(0)) await close();
  rmSync(root, { recursive: true, force: true });
});

const config = (env: Record<string, string> = {}): InlineConfig => ({
  root: app,
  configFile: false,
  logLevel: "silent",
  base: "/cube/",
  plugins: [setupFiles(env)],
});

async function serve(kind: "dev" | "preview", env?: Record<string, string>) {
  if (kind === "dev") {
    const server = await createServer({ ...config(env), server: { port: 0, host: "127.0.0.1" } });
    await server.listen();
    closing.push(() => server.close());
    return (server.httpServer!.address() as AddressInfo).port;
  }
  await build(config(env));
  const server = await preview({ ...config(env), preview: { port: 0, host: "127.0.0.1" } });
  closing.push(() => server.close());
  return (server.httpServer.address() as AddressInfo).port;
}

const get = (port: number, path: string) =>
  new Promise<{ status: number; text: string; fromFolder: boolean }>((resolve, reject) => {
    request({ host: "127.0.0.1", port, path }, (response) => {
      let text = "";
      response.on("data", (chunk: Buffer) => (text += chunk.toString()));
      response.on("end", () =>
        resolve({ status: response.statusCode!, text, fromFolder: response.headers["x-setup-folder"] === "1" }),
      );
    })
      .on("error", reject)
      .end();
  });

describe.each(["dev", "preview"] as const)("the %s server", (kind) => {
  it("serves all four files from the folder beside the repo", async () => {
    const port = await serve(kind);
    const served = await Promise.all(
      ["models/reader.onnx", "models/detector.onnx", "habits.json", "jperm.json"].map((f) => get(port, `/cube/${f}`)),
    );
    expect(served.map((s) => s.text)).toEqual(["folder reader", "folder detector", '"folder habits"', '"folder list"']);
    expect(served.every((s) => s.status === 200 && s.fromFolder)).toBe(true);
    expect(JSON.parse((await get(port, "/cube/setup-folder.json")).text)).toEqual({ path: folder, found: true });
  });

  it("leaves a file the app has of its own alone", async () => {
    write(join(app, "public/habits.json"), '"own habits"');
    const served = await get(await serve(kind), "/cube/habits.json");
    expect(served).toMatchObject({ text: '"own habits"', fromFolder: false });
  });

  it("uses the folder the environment names, and says when it is missing", async () => {
    const elsewhere = join(root, "elsewhere");
    const port = await serve(kind, { CUBEMETRICS_FILES: "../elsewhere" });
    expect(JSON.parse((await get(port, "/cube/setup-folder.json")).text)).toEqual({ path: elsewhere, found: false });
    expect((await get(port, "/cube/jperm.json")).text).not.toContain("folder list");
    write(join(elsewhere, "jperm.json"), '"other list"');
    expect((await get(port, "/cube/jperm.json")).text).toBe('"other list"');
  });

  it("serves nothing else in the folder or outside it", async () => {
    const port = await serve(kind);
    for (const path of [
      "private.txt",
      "models/private.txt",
      "../secret.txt",
      "models/../../secret.txt",
      "..%2fsecret.txt",
      "models/..%5c..%5csecret.txt",
      "%2e%2e/%2e%2e/secret.txt",
      "@fs/" + join(folder, "private.txt").replaceAll("\\", "/"),
      "@fs/" + join(folder, "jperm.json").replaceAll("\\", "/"),
    ]) {
      const { text } = await get(port, `/cube/${path}`);
      expect(text).not.toMatch(/^(not for serving|outside|"folder list")/);
    }
  });
});

it("puts nothing from the folder in a build", async () => {
  await build(config());
  const files = readdirSync(join(app, "dist"), { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  expect(files.map((f) => f.name)).toEqual(["index.html"]);
  expect(readFileSync(join(app, "dist/index.html"), "utf8")).not.toContain("cubemetrics-files");
});
