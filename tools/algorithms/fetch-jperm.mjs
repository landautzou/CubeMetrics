// Fetches J Perm's 2-look OLL, 2-look PLL, OLL and PLL lists from jperm.net into clips/algorithms/jperm.json,
// with the numbered F2L list from speedcubedb.com: J Perm publishes F2L only as an unnumbered PDF, and
// SpeedCubeDB's "F2L 1" to "F2L 41" is the standard numbering. Each F2L entry is the first Front Right algorithm.
// Neither site gives a licence, so the list stays on this computer and out of git (clips/ is ignored).
// Run by hand: node tools/algorithms/fetch-jperm.mjs [out.json]
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT = 9344;

// Each reader runs inside the page, so it must not use anything outside its own body.
const readJPerm = (url) =>
  location.href.replace(/\/$/, "") !== url
    ? []
    : [...document.querySelectorAll(".tdgroup-top")].flatMap((row) => {
        const name = row.querySelector(".td.name .td-text")?.textContent.trim();
        const alg = row.querySelector(".td.alg .td-text")?.textContent.trim();
        return name && alg ? [{ name, alg }] : [];
      });
const readSpeedCubeDb = (url) =>
  location.href.replace(/\/$/, "") !== url
    ? []
    : [...document.querySelectorAll('ul.list-group[data-t$=",0"]')].flatMap((list) => {
        const name = list.dataset.t.slice(0, -2);
        const alg = list.querySelector(".formatted-alg")?.textContent.trim();
        return /^F2L \d+$/.test(name) && alg ? [{ name, alg }] : [];
      });

const SETS = [
  ["2-Look OLL", "https://jperm.net/algs/2look/oll", readJPerm],
  ["2-Look PLL", "https://jperm.net/algs/2look/pll", readJPerm],
  ["OLL", "https://jperm.net/algs/oll", readJPerm],
  ["PLL", "https://jperm.net/algs/pll", readJPerm],
  ["F2L", "https://speedcubedb.com/a/3x3/F2L", readSpeedCubeDb],
];
const out = resolve(process.argv[2] ?? "clips/algorithms/jperm.json");
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const profile = mkdtempSync(join(tmpdir(), "jperm-"));
const edge = spawn(
  EDGE,
  ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "about:blank"],
  {
    stdio: "ignore",
  },
);

try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await wait(200);
    try {
      target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === "page");
    } catch {}
  }
  if (!target) throw new Error("Edge did not start");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => socket.addEventListener("open", done));
  let id = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    pending.get(message.id)?.(message.result);
    pending.delete(message.id);
  });
  const send = (method, params = {}) =>
    new Promise((done) => {
      pending.set(++id, done);
      socket.send(JSON.stringify({ id, method, params }));
    });

  // Ad scripts rewrite page text (one run found "ExploreData" glued to two OLL algorithms), so they are blocked.
  await send("Network.enable");
  await send("Network.setBlockedURLs", { urls: ["*googlesyndication*", "*doubleclick*", "*adtrafficquality*"] });

  const sets = [];
  for (const [name, url, read] of SETS) {
    await send("Page.navigate", { url });
    let cases = [];
    let before = -1;
    for (let i = 0; i < 40 && (cases.length === 0 || cases.length !== before); i++) {
      await wait(500);
      before = cases.length;
      const expression = `document.readyState === "complete" ? (${read})(${JSON.stringify(url)}) : []`;
      cases = (await send("Runtime.evaluate", { expression, returnByValue: true })).result.value ?? [];
    }
    if (cases.length === 0) throw new Error(`No algorithms found on ${url}`);
    const odd = cases.find((c) => !/^[URFDLBMESxyzurfdlbw2'’()\s]+$/.test(c.alg));
    if (odd) throw new Error(`"${odd.alg}" for ${name} ${odd.name} is not a list of moves`);
    sets.push({ name, source: new URL(url).hostname, cases });
    console.log(`${name}: ${cases.length} cases`);
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(
    out,
    JSON.stringify(
      { source: "jperm.net, by J Perm; F2L from speedcubedb.com", fetched: new Date().toISOString(), sets },
      null,
      2,
    ),
  );
  console.log(`Wrote ${out}`);
} finally {
  edge.kill();
  await wait(500);
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
process.exit(0);
