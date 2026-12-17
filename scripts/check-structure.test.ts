import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkStructure } from "./check-structure.mjs";

let root: string;

function write(rel: string, text: string) {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "structure-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("checkStructure", () => {
  it("flags a domain module importing screen code, and names the folder to use", () => {
    write("timer/timer.ts", 'import { formatSingle } from "../app/format";\n');
    const [v] = checkStructure(root);
    expect(v).toMatchObject({ file: "timer/timer.ts", line: 1 });
    expect(v!.message).toMatch(/^timer\/ is pure logic and must not import from app\//);
    expect(v!.message).toMatch(/Move the shared code into a domain folder/);
  });

  it("flags a domain module importing React, including through a dynamic import", () => {
    write("stats/stats.ts", 'export const x = 1;\nconst r = import("react");\n');
    const [v] = checkStructure(root);
    expect(v).toMatchObject({ file: "stats/stats.ts", line: 2 });
    expect(v!.message).toMatch(/must not import react/);
  });

  it("flags platform importing screen or drawing code", () => {
    write("platform/storage.ts", 'export * from "../viz/Topbar";\n');
    const [v] = checkStructure(root);
    expect(v!.message).toMatch(/^platform\/ is browser glue and must not import from viz\//);
  });

  it("flags viz importing app or platform", () => {
    write("viz/Topbar.tsx", 'import { download } from "../platform/download";\n');
    expect(checkStructure(root)[0]!.message).toMatch(/draws what it is given and must not import from platform\//);
  });

  it("flags cubing.js loaded statically anywhere but the scramble loader", () => {
    write("app/App.tsx", 'import { randomScrambleForEvent } from "cubing/scramble";\n');
    expect(checkStructure(root)[0]!.message).toMatch(/^cubing\.js must load in its own chunk/);
  });

  it("allows cubing.js only as a dynamic import in the scramble loader, and in tests", () => {
    write("platform/scrambles.ts", 'export const load = () => import("cubing/scramble");\n');
    write("cube/cube.oracle.test.ts", 'import { cube3x3x3 } from "cubing/puzzles";\n');
    expect(checkStructure(root)).toEqual([]);
  });

  it("flags a comment, and says what to do instead", () => {
    write("app/App.tsx", "const x = 1; // why\n");
    const [v] = checkStructure(root);
    expect(v).toMatchObject({ file: "app/App.tsx", line: 1 });
    expect(v!.message).toMatch(/^comments are not allowed in src\//);
  });

  it("allows triple-slash references and a suppression that states its reason", () => {
    write("vite-env.d.ts", '/// <reference types="vite/client" />\n');
    write("app/App.tsx", "// @ts-expect-error the DOM type is missing in jsdom\nconst x = 1;\n");
    expect(checkStructure(root)).toEqual([]);
  });

  it("flags a comment that only looks like a triple-slash reference", () => {
    write("app/App.tsx", "//// the cache must be cleared first\nconst x = 1;\n");
    expect(checkStructure(root)).toHaveLength(1);
  });

  it("flags a suppression with no reason", () => {
    write("app/App.tsx", "// @ts-expect-error\nconst x = 1;\n");
    expect(checkStructure(root)).toHaveLength(1);
  });

  it("allows app to import everything and domain to import domain", () => {
    write("app/App.tsx", 'import { x } from "../viz/Topbar";\nimport { y } from "../stats/stats";\n');
    write("stats/query.ts", 'import { z } from "./stats";\nimport { w } from "../timer/timer";\n');
    write("viz/Topbar.tsx", 'import { y } from "../stats/stats";\nimport type { React } from "react";\n');
    expect(checkStructure(root)).toEqual([]);
  });
});
