import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const repo = resolve(import.meta.dirname, "..");
let root: string;

const REPO_RULES = /^(?:cubemetrics|eslint)\((layering|scramble-import|no-comments|no-restricted-imports)\)$/;

interface Finding {
  file: string;
  line: number;
  rule: string;
  message: string;
}

function write(rel: string, text: string) {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function lint(files: Record<string, string>): Finding[] {
  const config = JSON.parse(readFileSync(join(repo, ".oxlintrc.json"), "utf8"));
  config.jsPlugins = config.jsPlugins.map((p: string) => resolve(repo, p));
  write(".oxlintrc.json", JSON.stringify(config));
  for (const [rel, text] of Object.entries(files)) write(rel, text);
  const cli = join(repo, "node_modules/oxlint/bin/oxlint");
  const run = spawnSync(process.execPath, [cli, "-c", ".oxlintrc.json", "-f", "json", "."], {
    cwd: root,
    encoding: "utf8",
  });
  const { diagnostics } = JSON.parse(run.stdout) as {
    diagnostics: {
      code: string;
      message: string;
      help?: string;
      filename: string;
      labels: { span: { line: number } }[];
    }[];
  };
  return diagnostics
    .filter((d) => REPO_RULES.test(d.code))
    .map((d) => ({
      file: d.filename.replaceAll("\\", "/"),
      line: d.labels[0]!.span.line,
      rule: d.code.replace(REPO_RULES, "$1"),
      message: [d.message, d.help].filter(Boolean).join(" "),
    }));
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "lint-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("cubemetrics/layering", () => {
  it("flags a domain module importing screen code, and names the folder to use", () => {
    const [f] = lint({ "src/timer/timer.ts": 'export { formatSingle } from "../app/format";\n' });
    expect(f).toMatchObject({ file: "src/timer/timer.ts", line: 1, rule: "layering" });
    expect(f!.message).toMatch(/^timer\/ is pure logic and must not import from app\//);
    expect(f!.message).toMatch(/Move the shared code into a domain folder/);
  });

  it("flags settings importing screen code, since settings is a domain folder", () => {
    const [f] = lint({ "src/settings/settings.ts": 'export { App } from "../app/App";\n' });
    expect(f!.message).toMatch(/^settings\/ is pure logic and must not import from app\//);
  });

  it("flags video importing browser glue or React, since video is a domain folder", () => {
    const findings = lint({
      "src/video/frameRate.ts":
        'export { openCamera } from "../platform/browser";\nexport const r = import("react");\n',
    });
    expect(findings.map((f) => f.message)).toEqual([
      expect.stringMatching(
        /^video\/ is pure logic and must not import from platform\/.*\(timer, .*video, storage, tracking, hands, training, sync\)/,
      ),
      expect.stringMatching(/^video\/ is pure logic and must not import react/),
    ]);
  });

  it("flags tracking importing browser glue, since the move search is a domain folder", () => {
    const [f] = lint({ "src/tracking/search.ts": 'export { createBrowserPlatform } from "../platform/browser";\n' });
    expect(f!.message).toMatch(/^tracking\/ is pure logic and must not import from platform\//);
  });

  it("flags analysis importing React or browser glue, since the live analysis session is a domain folder", () => {
    const findings = lint({
      "src/analysis/session.ts":
        'export { browserAnalysis } from "../platform/analysis";\nexport const r = import("react");\n',
    });
    expect(findings.map((f) => f.message)).toEqual([
      expect.stringMatching(/^analysis\/ is pure logic and must not import from platform\//),
      expect.stringMatching(/^analysis\/ is pure logic and must not import react/),
    ]);
  });

  it("flags storage importing browser glue, since the solve store's logic is a domain folder", () => {
    const [f] = lint({ "src/storage/library.ts": 'export { createBrowserPlatform } from "../platform/browser";\n' });
    expect(f!.message).toMatch(/^storage\/ is pure logic and must not import from platform\//);
  });

  it("flags a domain module importing React, including through a dynamic import", () => {
    const [f] = lint({ "src/stats/stats.ts": 'export const x = 1;\nexport const r = import("react");\n' });
    expect(f).toMatchObject({ file: "src/stats/stats.ts", line: 2 });
    expect(f!.message).toMatch(/must not import react/);
  });

  it("flags platform importing screen or drawing code", () => {
    const [f] = lint({ "src/platform/storage.ts": 'export * from "../viz/Topbar";\n' });
    expect(f!.message).toMatch(/^platform\/ is browser glue and must not import from viz\//);
  });

  it("flags viz reaching into app for shared formatting, as it did before formatting moved to stats", () => {
    const [f] = lint({ "src/viz/SolveList.tsx": 'export { formatSingle } from "../app/format";\n' });
    expect(f!.message).toMatch(
      /draws what it is given and must not import from app\/.*shared formatting belongs in stats\//,
    );
  });

  it("leaves imports that climb out of src/ to the other checks", () => {
    expect(lint({ "src/stats/stats.ts": 'export { x } from "../../app/helper";\n' })).toEqual([]);
  });

  it("allows app to import everything and domain to import domain", () => {
    const findings = lint({
      "src/app/App.tsx": 'export { x } from "../viz/Topbar";\nexport { y } from "../stats/stats";\n',
      "src/stats/query.ts": 'export { z } from "./stats";\nexport { w } from "../timer/timer";\n',
      "src/viz/Topbar.tsx": 'export { y } from "../stats/stats";\nexport type { ReactNode } from "react";\n',
    });
    expect(findings).toEqual([]);
  });
});

describe("cubemetrics/scramble-import", () => {
  it("flags cubing.js imported statically by the entry file, which crashed the scramble worker", () => {
    const [f] = lint({ "src/main.tsx": 'export { randomScrambleForEvent } from "cubing/scramble";\n' });
    expect(f).toMatchObject({ rule: "scramble-import" });
    expect(f!.message).toMatch(
      /^cubing\.js must load in its own chunk: import it only with import\(\) inside src\/platform\/browser\.ts/,
    );
  });

  it("flags a static import even inside the scramble loader", () => {
    const [f] = lint({ "src/platform/browser.ts": 'export { randomScrambleForEvent } from "cubing/scramble";\n' });
    expect(f).toMatchObject({ rule: "scramble-import" });
  });

  it("allows cubing.js only as a dynamic import in the scramble loader, and in tests", () => {
    const findings = lint({
      "src/platform/browser.ts": 'export const load = () => import("cubing/scramble");\n',
      "src/cube/cube.oracle.test.ts": 'export { cube3x3x3 } from "cubing/puzzles";\n',
    });
    expect(findings).toEqual([]);
  });
});

describe("cubemetrics/no-comments", () => {
  it("flags a comment explaining a workaround, and says what to do instead", () => {
    const [f] = lint({
      "src/app/App.tsx": "export const x = 1; // a space released in another window never arrives\n",
    });
    expect(f).toMatchObject({ file: "src/app/App.tsx", line: 1, rule: "no-comments" });
    expect(f!.message).toMatch(
      /^comments are not allowed in src\/ or lint\/\. Rename the thing, or extract a function/,
    );
  });

  it("flags documentation blocks and comments in the lint plugin itself", () => {
    const findings = lint({ "lint/rule.ts": "/** Checks things. */\nexport const x = 1;\n" });
    expect(findings).toMatchObject([{ file: "lint/rule.ts", rule: "no-comments" }]);
  });

  it("allows triple-slash references, and suppressions that state their reason", () => {
    const findings = lint({
      "src/vite-env.d.ts": '/// <reference types="vite/client" />\n',
      "src/app/App.tsx":
        "// @ts-expect-error the DOM type is missing in jsdom\nexport const x: number = 1;\n" +
        "// oxlint-disable-next-line no-var -- kept to match cstimer's export\nexport var y = 2;\n",
    });
    expect(findings).toEqual([]);
  });

  it("flags a comment that only looks like a triple-slash reference", () => {
    expect(lint({ "src/app/App.tsx": "//// the cache must be cleared first\nexport const x = 1;\n" })).toHaveLength(1);
  });

  it("flags suppressions with no reason", () => {
    const findings = lint({
      "src/app/App.tsx":
        "// @ts-expect-error\nexport const x = 1;\n// oxlint-disable-next-line no-var\nexport var y = 2;\n",
    });
    expect(findings.map((f) => f.line)).toEqual([1, 3]);
  });

  it("leaves comments outside src/ and lint/ alone", () => {
    expect(lint({ "vite.config.ts": "// pre-bundling hides the worker file\nexport default {};\n" })).toEqual([]);
  });
});

describe("test globals", () => {
  it("flags importing describe, it or expect from vitest, which sometimes gave a second, broken vitest", () => {
    const [f] = lint({ "src/app/keys.test.ts": 'import { describe } from "vitest";\ndescribe("keys", () => {});\n' });
    expect(f).toMatchObject({ rule: "no-restricted-imports", line: 1 });
    expect(f!.message).toMatch(/Use the test globals/);
  });

  it("allows the vitest config types", () => {
    const config = 'import { defineConfig } from "vitest/config";\nexport default defineConfig({});\n';
    expect(lint({ "vite.config.ts": config })).toEqual([]);
  });
});
