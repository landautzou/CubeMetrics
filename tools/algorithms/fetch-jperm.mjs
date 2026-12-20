// Fetches J Perm's 2-look OLL, 2-look PLL, OLL and PLL lists from jperm.net into clips/algorithms/jperm.json.
// The site gives no licence ("© J Perm"), so the list stays on this computer and out of git (clips/ is ignored).
// Run by hand: node tools/algorithms/fetch-jperm.mjs [out.json]
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT = 9344;
const SETS = [
  ["2-Look OLL", "https://jperm.net/algs/2look/oll"],
  ["2-Look PLL", "https://jperm.net/algs/2look/pll"],
  ["OLL", "https://jperm.net/algs/oll"],
  ["PLL", "https://jperm.net/algs/pll"],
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

  const read = (url) =>
    location.href.replace(/\/$/, "") !== url
      ? []
      : [...document.querySelectorAll(".tdgroup-top")].flatMap((row) => {
          const name = row.querySelector(".td.name .td-text")?.textContent.trim();
          const alg = row.querySelector(".td.alg .td-text")?.textContent.trim();
          return name && alg ? [{ name, alg }] : [];
        });

  const sets = [];
  for (const [name, url] of SETS) {
    await send("Page.navigate", { url });
    let cases = [];
    for (let i = 0; i < 40 && cases.length === 0; i++) {
      await wait(500);
      const expression = `(${read})(${JSON.stringify(url)})`;
      cases = (await send("Runtime.evaluate", { expression, returnByValue: true })).result.value ?? [];
    }
    if (cases.length === 0) throw new Error(`No algorithms found on ${url}`);
    sets.push({ name, cases });
    console.log(`${name}: ${cases.length} cases`);
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(
    out,
    JSON.stringify({ source: "jperm.net, by J Perm", fetched: new Date().toISOString(), sets }, null, 2),
  );
  console.log(`Wrote ${out}`);
} finally {
  edge.kill();
  await wait(500);
  rmSync(profile, { recursive: true, force: true });
}
process.exit(0);
