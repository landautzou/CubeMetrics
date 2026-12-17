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

  it("allows app to import everything and domain to import domain", () => {
    write("app/App.tsx", 'import { x } from "../viz/Topbar";\nimport { y } from "../stats/stats";\n');
    write("stats/query.ts", 'import { z } from "./stats";\nimport { w } from "../timer/timer";\n');
    write("viz/Topbar.tsx", 'import { y } from "../stats/stats";\nimport type { React } from "react";\n');
    expect(checkStructure(root)).toEqual([]);
  });
});
