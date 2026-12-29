import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";

export const OFFLINE_FILE = "offline.js";
const LARGE_BYTES = 5_000_000;
// Background photos are kept once somebody picks one, like the large files.
const PHOTO = /\.jpg$/;

export interface Site {
  version: string;
  files: string[];
  large: string[];
}

const isLeftOut = (path: string) => path === OFFLINE_FILE || path === "jperm.json" || path.startsWith("models/");

export function siteOf(folder: string): Site {
  const paths = readdirSync(folder, { recursive: true, encoding: "utf8" })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => !isLeftOut(path) && statSync(join(folder, path)).isFile())
    .sort();
  const hash = createHash("sha256");
  for (const path of paths) hash.update(path).update(readFileSync(join(folder, path)));
  const isLarge = (path: string) => PHOTO.test(path) || statSync(join(folder, path)).size > LARGE_BYTES;
  return {
    version: hash.digest("hex").slice(0, 12),
    files: paths.filter((path) => !isLarge(path)),
    large: paths.filter(isLarge),
  };
}

export const workerText = (site: Site) =>
  `const SITE = ${JSON.stringify(site)};\n${readFileSync(join(import.meta.dirname, "worker.js"), "utf8")}`;

/** Writes offline.js into a build, with the list of the files it keeps. Dev has no offline copy. */
export function offline(): Plugin {
  let folder = "";
  return {
    name: "cubemetrics-offline",
    apply: "build",
    configResolved(config) {
      folder = resolve(config.root, config.build.outDir);
    },
    writeBundle: {
      order: "post",
      sequential: true,
      handler() {
        writeFileSync(join(folder, OFFLINE_FILE), workerText(siteOf(folder)));
      },
    },
  };
}
