import { definePlugin, defineRule, type Context, type ESTree } from "@oxlint/plugins";

const DOMAIN = [
  "timer",
  "cube",
  "stats",
  "settings",
  "formats",
  "analysis",
  "video",
  "storage",
  "tracking",
  "hands",
  "training",
  "sync",
];

const LAYERS = [
  {
    folders: DOMAIN,
    forbid: ["app", "viz", "platform"],
    message: (folder: string, target: string) =>
      `${folder}/ is pure logic and must not import from ${target}/. Move the shared code into a domain folder (${DOMAIN.join(", ")}), or take the value as a parameter from app/.`,
  },
  {
    folders: ["platform"],
    forbid: ["app", "viz"],
    message: (folder: string, target: string) =>
      `${folder}/ is browser glue and must not import from ${target}/. Give the screen what it needs through the Platform contract in platform/browser.ts.`,
  },
  {
    folders: ["viz"],
    forbid: ["app", "platform"],
    message: (folder: string, target: string) =>
      `${folder}/ draws what it is given and must not import from ${target}/. Take the values as props from app/; shared formatting belongs in stats/.`,
  },
];

const SCRAMBLE_LOADER = "platform/browser.ts";

const COMMENT_MESSAGE =
  "comments are not allowed in src/ or lint/. Rename the thing, or extract a function, so the code says what the comment would have said. Two exceptions must state their reason: // @ts-expect-error <reason>, and // oxlint-disable-next-line <rule> -- <reason>.";

function srcPath(context: Context): string | null {
  const path = context.filename.replaceAll("\\", "/");
  const at = path.lastIndexOf("/src/");
  return at === -1 ? null : path.slice(at + "/src/".length);
}

function topFolder(path: string): string | null {
  const slash = path.indexOf("/");
  return slash === -1 ? null : path.slice(0, slash);
}

function resolveInSrc(fileInSrc: string, specifier: string): string | null {
  const parts = fileInSrc.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else if (part !== ".") parts.push(part);
  }
  return parts.join("/");
}

const isReact = (specifier: string) => /^react(-dom)?(\/|$)/.test(specifier);
const isCubing = (specifier: string) => specifier === "cubing" || specifier.startsWith("cubing/");
const isTest = (fileInSrc: string) => /\.test\.tsx?$/.test(fileInSrc);

type ModuleSource = ESTree.StringLiteral | ESTree.Expression;

function eachImport(visit: (source: ModuleSource, dynamic: boolean) => void) {
  return {
    ImportDeclaration: (node: ESTree.ImportDeclaration) => visit(node.source, false),
    ExportNamedDeclaration: (node: ESTree.ExportNamedDeclaration) => node.source && visit(node.source, false),
    ExportAllDeclaration: (node: ESTree.ExportAllDeclaration) => visit(node.source, false),
    ImportExpression: (node: ESTree.ImportExpression) => visit(node.source, true),
  };
}

function specifierOf(source: ModuleSource): string | null {
  return source.type === "Literal" && typeof source.value === "string" ? source.value : null;
}

const layering = defineRule({
  create(context) {
    const file = srcPath(context);
    const folder = file && topFolder(file);
    if (!file || !folder) return {};
    return eachImport((source) => {
      const specifier = specifierOf(source);
      if (specifier === null) return;
      if (DOMAIN.includes(folder) && isReact(specifier)) {
        context.report({
          node: source,
          message: `${folder}/ is pure logic and must not import react. Keep the React code in app/ or viz/ and call the pure function from there.`,
        });
        return;
      }
      if (!specifier.startsWith(".")) return;
      const resolved = resolveInSrc(file, specifier);
      const target = resolved && topFolder(resolved);
      const layer = LAYERS.find((l) => l.folders.includes(folder) && target && l.forbid.includes(target));
      if (layer && target) context.report({ node: source, message: layer.message(folder, target) });
    });
  },
});

const scrambleImport = defineRule({
  create(context) {
    const file = srcPath(context);
    if (!file || isTest(file)) return {};
    return eachImport((source, dynamic) => {
      const specifier = specifierOf(source);
      if (specifier === null || !isCubing(specifier)) return;
      if (dynamic && file === SCRAMBLE_LOADER) return;
      context.report({
        node: source,
        message: `cubing.js must load in its own chunk: import it only with import() inside src/${SCRAMBLE_LOADER}. A static import puts it in the entry chunk, and the scramble worker would then run the app's startup code and crash.`,
      });
    });
  },
});

function commentAllowed(value: string): boolean {
  if (/^\/\s*<reference\s/.test(value)) return true;
  if (/^\s*@ts-expect-error\s+\S/.test(value)) return true;
  return /^\s*oxlint-disable-next-line\s+\S+.*\s--\s+\S/.test(value);
}

const noComments = defineRule({
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (!commentAllowed(comment.value)) context.report({ node: comment, message: COMMENT_MESSAGE });
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "cubemetrics" },
  rules: { layering, "scramble-import": scrambleImport, "no-comments": noComments },
});
