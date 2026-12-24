import { createReadStream, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type { Connect, Plugin } from "vite";
import { FROM_FOLDER, SETUP_FOLDER, SITE_NAMES, type SetupFolder } from "../../src/analysis/siteFiles";

const DEFAULT_FOLDER = "../cubemetrics-files";

const fileAt = (path: string) => {
  const found = statSync(path, { throwIfNoEntry: false });
  return found?.isFile() ? found : null;
};

// Only the four names below are ever looked up, so no request can reach another file.
function answer(folder: string, base: string, own: string): Connect.NextHandleFunction {
  const names = new Map(Object.values(SITE_NAMES).map((name) => [base + name, name]));
  return (request, response, next) => {
    if (request.method !== "GET" && request.method !== "HEAD") return next();
    const path = request.url?.split("?")[0] ?? "";
    if (path === base + SETUP_FOLDER) {
      const about: SetupFolder = {
        path: folder,
        found: statSync(folder, { throwIfNoEntry: false })?.isDirectory() ?? false,
      };
      response.setHeader("content-type", "application/json");
      return response.end(JSON.stringify(about));
    }
    const name = names.get(path);
    if (name === undefined || fileAt(join(own, name))) return next();
    const file = join(folder, basename(name));
    const found = fileAt(file);
    if (!found) return next();
    response.setHeader("content-type", name.endsWith(".json") ? "application/json" : "application/octet-stream");
    response.setHeader("content-length", found.size);
    response.setHeader("cache-control", "no-cache");
    response.setHeader(FROM_FOLDER, "1");
    if (request.method === "HEAD") return response.end();
    createReadStream(file)
      .on("error", () => response.destroy())
      .pipe(response);
  };
}

/** Lets the dev and preview servers fall back to a folder outside the repo. It adds nothing to a build. */
export function setupFiles(env: Record<string, string | undefined> = process.env): Plugin {
  const folderOf = (root: string) => resolve(root, env.CUBEMETRICS_FILES || DEFAULT_FOLDER);
  return {
    name: "cubemetrics-setup-files",
    configureServer({ config, middlewares }) {
      middlewares.use(answer(folderOf(config.root), config.base, config.publicDir));
    },
    configurePreviewServer({ config, middlewares }) {
      middlewares.use(answer(folderOf(config.root), config.base, resolve(config.root, config.build.outDir)));
    },
  };
}
