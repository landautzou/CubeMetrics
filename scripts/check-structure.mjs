// Layering check for src/. Each folder may import only what its rule allows.
// Run by `npm run typecheck`; a violation fails the build with a message that
// names the folder to import from instead.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const { parseSync } = createRequire(import.meta.url)("rolldown/experimental");

const DOMAIN = ["timer", "cube", "stats", "formats"];

/** Which folders each rule forbids, and why in the message it prints. */
const RULES = [
  {
    folders: DOMAIN,
    forbid: ["app", "viz", "platform"],
    message: (folder, target) =>
      `${folder}/ is pure logic and must not import from ${target}/. Move the shared code into a domain folder (timer, cube, stats or formats), or take the value as a parameter from app/.`,
  },
  {
    folders: ["platform"],
    forbid: ["app", "viz"],
    message: (folder, target) =>
      `${folder}/ is browser glue and must not import from ${target}/. Give the screen what it needs through AppDeps in main.tsx.`,
  },
  {
    folders: ["viz"],
    forbid: ["app", "platform"],
    message: (folder, target) =>
      `${folder}/ draws what it is given and must not import from ${target}/. Take the values as props from app/; shared formatting belongs in stats/.`,
  },
];

const PURE_FOLDERS = DOMAIN;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const IMPORT =
  /(?:\bimport\s[^'"`;]*?\sfrom\s*|\bexport\s[^'"`;]*?\sfrom\s*|\bimport\s*\(\s*|\bimport\s*)["']([^"']+)["']/g;

/** Every violation under srcDir, as { file, line, message }. */
export function checkStructure(srcDir) {
  const violations = [];
  for (const file of walk(srcDir)) {
    const rel = relative(srcDir, file).split(sep).join("/");
    const folder = rel.includes("/") ? rel.split("/")[0] : null;
    const text = readFileSync(file, "utf8");
    for (const comment of commentViolations(file, text)) violations.push({ file: rel, ...comment });
    for (const match of text.matchAll(IMPORT)) {
      const spec = match[1];
      const line = text.slice(0, match.index).split("\n").length;
      const dynamic = /^import\s*\(/.test(match[0]);
      const problem = cubingProblem(rel, spec, dynamic) ?? problemFor(folder, rel, spec);
      if (problem) violations.push({ file: rel, line, message: problem });
    }
  }
  return violations;
}

const COMMENT_MESSAGE =
  "comments are not allowed in src/. Rename the thing, or extract a function, so the code says what the comment would have said. A type-checker suppression is allowed only with its reason: // @ts-expect-error <reason>.";

/** Allowed: triple-slash references, and a suppression that states its reason. */
function commentAllowed(value) {
  if (/^\/\s*<reference\s/.test(value)) return true;
  return /^\s*@ts-expect-error\s+\S/.test(value);
}

function commentViolations(file, text) {
  const { comments } = parseSync(file, text, { lang: file.endsWith(".tsx") ? "tsx" : "ts" });
  return comments
    .filter((c) => !commentAllowed(c.value))
    .map((c) => ({ line: text.slice(0, c.start).split("\n").length, message: COMMENT_MESSAGE }));
}

const SCRAMBLE_LOADER = "platform/scrambles.ts";

/**
 * cubing.js must load in its own chunk. Its scramble worker imports that chunk;
 * if the entry chunk loaded it, the worker would run the app's startup code.
 */
function cubingProblem(rel, spec, dynamic) {
  if (!(spec === "cubing" || spec.startsWith("cubing/"))) return null;
  if (/\.test\.tsx?$/.test(rel)) return null;
  if (rel === SCRAMBLE_LOADER && dynamic) return null;
  return `cubing.js must load in its own chunk: import it only with import() inside ${SCRAMBLE_LOADER}. A static import puts it in the entry chunk, and the scramble worker would then run the app's startup code and crash.`;
}

function problemFor(folder, rel, spec) {
  if (!spec.startsWith(".")) {
    if (folder && PURE_FOLDERS.includes(folder) && (spec === "react" || spec.startsWith("react/"))) {
      return `${folder}/ is pure logic and must not import react. Keep the React code in app/ or viz/ and call the pure function from there.`;
    }
    return null;
  }
  const target = posix.normalize(posix.join(posix.dirname(rel), spec));
  if (target.startsWith("..")) return null;
  const targetFolder = target.includes("/") ? target.split("/")[0] : null;
  if (!folder || !targetFolder) return null;
  for (const rule of RULES) {
    if (rule.folders.includes(folder) && rule.forbid.includes(targetFolder)) return rule.message(folder, targetFolder);
  }
  return null;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const srcDir = fileURLToPath(new URL("../src", import.meta.url));
  const violations = checkStructure(srcDir);
  for (const v of violations) console.error(`src/${v.file}:${v.line}: ${v.message}`);
  if (violations.length) process.exit(1);
  console.log("structure: ok");
}
