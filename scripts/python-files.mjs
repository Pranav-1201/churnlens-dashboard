// Puts Python for the browser and the project's modules into dist/python (DEC-028).
// Runs last in "npm run build". Pyodide itself comes from npm, which checks it against
// package-lock.json. The packages come from Pyodide's file server and are checked here against
// the checksums in Pyodide's own lock file. Downloads are kept in node_modules/.cache.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const from = "node_modules/pyodide";
const lock = JSON.parse(readFileSync(`${from}/pyodide-lock.json`, "utf8")).packages;
const { version } = JSON.parse(readFileSync(`${from}/package.json`, "utf8"));
const out = `dist/python/${version}`;
const cache = `node_modules/.cache/pyodide-${version}`;
mkdirSync(out, { recursive: true });
mkdirSync(cache, { recursive: true });

for (const f of ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]) {
  copyFileSync(`${from}/${f}`, `${out}/${f}`);
}

const packages = ["numpy", "pandas", "scikit-learn", "pyyaml"];
const needed = new Set();
(function add(names) {
  for (const n of names) {
    if (needed.has(n)) continue;
    if (!lock[n]) throw new Error(`Pyodide ${version} has no package ${n}`);
    needed.add(n);
    add(lock[n].depends.map((d) => d.toLowerCase()));
  }
})(packages);

const matches = (bytes, sha256) => createHash("sha256").update(bytes).digest("hex") === sha256;
let total = 0;
for (const n of needed) {
  const { file_name: file, sha256 } = lock[n];
  const kept = `${cache}/${file}`;
  if (!existsSync(kept) || !matches(readFileSync(kept), sha256)) {
    const answer = await fetch(`https://cdn.jsdelivr.net/pyodide/v${version}/full/${file}`);
    if (!answer.ok) throw new Error(`${file}: HTTP ${answer.status}`);
    const bytes = Buffer.from(await answer.arrayBuffer());
    if (!matches(bytes, sha256)) throw new Error(`${file}: the checksum does not match pyodide-lock.json`);
    writeFileSync(kept, bytes);
  }
  copyFileSync(kept, `${out}/${file}`);
  total += readFileSync(kept).length;
}

const modules = ["config", "features", "calibration", "modeling", "decision", "own_data"];
const files = { "backend/config.yaml": readFileSync("backend/config.yaml", "utf8"), "backend/churn_intel/__init__.py": "" };
for (const m of modules) files[`backend/churn_intel/${m}.py`] = readFileSync(`backend/churn_intel/${m}.py`, "utf8");
// The worker (public/own-data-worker.js) reads this first, so the version is written once.
writeFileSync("dist/python/project.json", JSON.stringify({ base: `/python/${version}/`, packages, files }));
writeFileSync(`${out}/README.txt`, [
  `Pyodide ${version}, unchanged, under the Mozilla Public License 2.0. Source: https://github.com/pyodide/pyodide`,
  "Python packages, unchanged, as built by the Pyodide project. Each file contains its own licence:",
  ...[...needed].map((n) => `  ${lock[n].name} ${lock[n].version}`),
  "",
].join("\n"));
console.log(`Python ${version} for the browser: ${needed.size} packages, ${(total / 1e6).toFixed(1)} MB`);
