// chm-store smoke test.
// Starts the compiled CBE executable (default) or the interpreter, creates real
// .chm fixtures (ZIP store), then exercises browse/search/install/update/uninstall.
//
// Run from the chm-store directory:
//   node tests/smoke.mjs
//   CHM_STORE_MODE=interpreter node tests/smoke.mjs
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.env.CHM_STORE_MODE || "cbe";
const exe = process.env.APP_EXE || path.join(root, process.platform === "win32" ? "chm-store.exe" : "chm-store");
const chpp = process.env.CHPP || path.resolve(root, "../../chronos/chpp.exe");
const port = Number(process.env.CHM_STORE_PORT || (mode === "interpreter" ? 18797 : 18796));
const base = `http://127.0.0.1:${port}`;
const tmpRoot = path.join(root, "tests", "tmp-" + mode);
const repoDir = path.join(tmpRoot, "repo");
const packagesDir = path.join(tmpRoot, "packages");
const cliPackagesDir = path.join(tmpRoot, "cli-packages");

if (mode === "cbe" && !fs.existsSync(exe)) {
  console.error(`missing executable: ${exe} (run: chpp cbe chm-store.chpp -o chm-store.exe)`);
  process.exit(2);
}
if (mode === "interpreter" && !fs.existsSync(chpp)) {
  console.error(`missing chpp: ${chpp}`);
  process.exit(2);
}

// ---- ZIP store writer (no dependencies) ----
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, "utf8");
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(33, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(33, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, centralBuf, eocd]);
}
function makePackage({ name, importName, version, description = "", requires = [], author = "Chm Store Test", extraFiles = {}, changelog = [] }) {
  const versionArr = version.split(".").map(Number);
  const manifest = {
    name,
    import: importName,
    version: versionArr,
    description,
    author,
    main: "index.chpp",
    requires,
    descriptions: ["README.md"],
    changelog,
  };
  const indexChpp = `// ${name} ${version}\nfn ${importName}_version() {\n    return "${version}"\n}\n`;
  const files = {
    "chm.json": JSON.stringify(manifest, null, 2) + "\n",
    "index.chpp": indexChpp,
    "README.md": `# ${name}\n\n${description}\n`,
    ...extraFiles,
  };
  const file = `${name}-${version}.chm`;
  const data = makeZip(files);
  fs.writeFileSync(path.join(repoDir, file), data);
  return {
    file,
    manifest: { ...manifest, version },
    bytes: data.length,
    sha256: crypto.createHash("sha256").update(data).digest("hex"),
  };
}
function writeIndex(entries) {
  const packages = entries.map((e) => ({
    name: e.manifest.name,
    import: e.manifest.import,
    version: e.manifest.version,
    description: e.manifest.description,
    author: e.manifest.author,
    main: e.manifest.main,
    requires: e.manifest.requires,
    descriptions: e.manifest.descriptions,
    changelog: e.manifest.changelog,
    file: e.file,
    bytes: e.bytes,
    sha256: e.sha256,
  }));
  fs.writeFileSync(path.join(repoDir, "index.json"), JSON.stringify({ version: 1, packages, errors: [] }, null, 2) + "\n");
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function quoteArg(s) {
  if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(s)) return s;
  return '"' + String(s).replace(/"/g, '\\"') + '"';
}
function runCli(args) {
  const cliEnv = {
    ...process.env,
    CHM_STORE_REPO: repoDir,
    CHMM_PACKAGES_DIR: cliPackagesDir,
  };
  if (mode === "interpreter") {
    cliEnv.CHM_STORE_ARGS = args.map(quoteArg).join(" ");
    return spawnSync(chpp, ["run", path.join(root, "chm-store.chpp")], { cwd: root, env: cliEnv, encoding: "utf8" });
  }
  return spawnSync(exe, args, { cwd: root, env: cliEnv, encoding: "utf8" });
}

fs.rmSync(tmpRoot, { recursive: true, force: true });
fs.mkdirSync(repoDir, { recursive: true });
fs.mkdirSync(packagesDir, { recursive: true });

// Repo fixtures: alpha depends on beta; gamma has a Chinese description.
// delta/consumer/epsilon exercise version constraints and conflict detection.
const beta = makePackage({ name: "beta", importName: "beta", version: "0.2.0", description: "Shared helpers for packages.", changelog: ["Beta 0.2.0 共享工具。"] });
const alpha1 = makePackage({
  name: "alpha",
  importName: "alpha",
  version: "0.1.0",
  description: "First package in the local store.",
  requires: ["beta"],
  extraFiles: { "lib/util.chpp": "fn twice(x) { return x * 2 }\n" },
  changelog: ["初始版本：搜索与安装。"],
});
const gamma = makePackage({
  name: "gamma",
  importName: "gamma",
  version: "1.0.0",
  description: "本地搜索测试工具包",
  author: "Local Author",
});
const delta = makePackage({
  name: "delta",
  importName: "delta",
  version: "1.0.0",
  description: "Requires a beta range.",
  requires: { beta: ">=0.2.0 <0.4.0" },
});
const consumer = makePackage({
  name: "consumer",
  importName: "consumer",
  version: "1.0.0",
  description: "Pins beta to the 0.2 line.",
  requires: { beta: "<=0.2.0" },
});
const epsilon = makePackage({
  name: "epsilon",
  importName: "epsilon",
  version: "1.0.0",
  description: "Requires an unavailable beta version.",
  requires: { beta: ">=9.0.0" },
});
fs.writeFileSync(path.join(repoDir, "broken.chm"), "this is not a zip file");

const env = {
  ...process.env,
  CHM_STORE_PORT: String(port),
  CHM_STORE_REPO: repoDir,
  CHMM_PACKAGES_DIR: packagesDir,
  CHM_STORE_UI: "ui",
};
const server = mode === "interpreter"
  ? spawn(chpp, ["run", path.join(root, "chm-store.chpp")], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] })
  : spawn(exe, [], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
let serverLog = "";
server.stdout.on("data", (b) => { serverLog += b.toString(); });
server.stderr.on("data", (b) => { serverLog += b.toString(); });

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(base + "/api/health");
      if (r.ok) return await r.json();
    } catch {}
    await sleep(100);
  }
  throw new Error("server did not start\n" + serverLog);
}
async function getJson(route) {
  const r = await fetch(base + route);
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`GET ${route} returned HTTP ${r.status} with non-JSON body: ${text.slice(0, 300)}`);
  }
}
async function post(route, payload) {
  const r = await fetch(base + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`POST ${route} returned HTTP ${r.status} with non-JSON body: ${text.slice(0, 300)}`);
  }
}

try {
  const health = await waitForServer();
  assert(health.ok && health.app === "chm-store", "health check failed: " + JSON.stringify(health));
  assert(health.version === "0.8.0", "version mismatch: " + health.version);
  assert(path.resolve(health.repo) === path.resolve(repoDir), "health repo mismatch: " + health.repo);
  assert(health.history_count === 0, "fresh packages dir should have no history: " + health.history_count);

  const page = await (await fetch(base + "/")).text();
  assert(page.includes("<title>Chm Store"), "UI page not served");
  assert(page.includes("LOCAL PACKAGE STORE"), "UI marker missing");
  assert(page.includes("安装历史") && page.includes("historyList"), "UI history card missing");
  assert(page.includes("依赖与更新") && page.includes("graphList") && page.includes("updatesList"), "UI insights panel missing");
  assert(page.includes('id="graphFilter"') && page.includes('id="graphStatus"') && page.includes('id="pathFrom"') && page.includes('id="pathTo"') &&
    page.includes('id="pathBtn"') && page.includes('id="graphPathSummary"'), "UI graph interaction controls missing");
  assert(page.includes('id="graphExportFormat"') && page.includes('id="graphCopyBtn"') && page.includes('id="graphDownloadBtn"'),
    "UI graph export controls missing");

  const emptyHistory = await getJson("/api/history");
  assert(emptyHistory.ok && emptyHistory.total === 0 && emptyHistory.entries.length === 0, "fresh history should be empty: " + JSON.stringify(emptyHistory));

  // Version constraint checker: same matrix as chmm's TestVersionSatisfies.
  // 两边要是有一边改了，这个矩阵和 chmm 的测试都得跟着改，不然线上迟早分叉。
  const constraintCases = [
    ["1.2.3", "*", true],
    ["1.2.3", "", true],
    ["1.2.3", "1.2.3", true],
    ["1.2.3", "1.2.4", false],
    ["1.2.3", ">=1.0.0", true],
    ["1.2.3", ">=2.0.0", false],
    ["1.2.3", "<=1.2.3", true],
    ["1.2.3", ">1.2.3", false],
    ["1.2.3", "<2.0.0", true],
    ["1.5.0", "^1.2.0", true],
    ["2.0.0", "^1.2.0", false],
    ["1.2.9", "~1.2.0", true],
    ["1.3.0", "~1.2.0", false],
    ["1.5.0", ">=1.0.0 <2.0.0", true],
    ["2.5.0", ">=1.0.0 <2.0.0", false],
    ["0.5.0", ">=1.0.0 <2.0.0", false],
    ["1.0.0", ">=1.0.0 <2.0.0", true],
    ["1.999.999", ">=1.0.0 <2.0.0", true],
    ["1.5.0", ">=1.0.0 <2.0.0 || >=3.0.0", true],
    ["3.5.0", ">=1.0.0 <2.0.0 || >=3.0.0", true],
    ["2.5.0", ">=1.0.0 <2.0.0 || >=3.0.0", false],
    ["1.5.0", ">=1.0.0 <2.0.0 !=1.9.9", true],
    ["1.9.9", ">=1.0.0 <2.0.0 !=1.9.9", false],
    ["1.2.3", "=1.2.3", true],
    ["1.2.3", "!=1.2.3", false],
    ["v1.0.0", ">=1.0.0", true],
    ["1.0.0-beta", "<=1.0.0", true],
  ];
  for (const [version, constraint, want] of constraintCases) {
    const checked = await post("/api/constraints/check", { version, constraint });
    assert(checked.ok && checked.satisfies === want,
      `constraint ${constraint} on ${version}: got ${JSON.stringify(checked)}, want ${want}`);
  }
  const badConstraint = await post("/api/constraints/check", { version: 1, constraint: "*" });
  assert(badConstraint.ok === false, "non-string version should be rejected");

  // Browse (scan .chm directly, no index.json yet)
  const scanned = await post("/api/packages", {});
  assert(scanned.ok && scanned.total === 6, "scan should find 6 packages: " + JSON.stringify(scanned));
  assert(scanned.from_index === false, "should be scanning .chm files");
  assert(scanned.errors.length === 1 && scanned.errors[0].includes("broken.chm"), "broken.chm should be reported: " + JSON.stringify(scanned.errors));
  const alphaEntry = scanned.packages.find((p) => p.name === "alpha");
  assert(alphaEntry && alphaEntry.requires.length === 1 && alphaEntry.requires[0] === "beta", "alpha requires beta missing");
  assert(alphaEntry.requirements.length === 1 && alphaEntry.requirements[0].constraint === "*", "alpha wildcard requirement missing");
  assert(Array.isArray(alphaEntry.changelog) && alphaEntry.changelog[0] === "初始版本：搜索与安装。", "scanned changelog missing: " + JSON.stringify(alphaEntry.changelog));
  const deltaEntry = scanned.packages.find((p) => p.name === "delta");
  assert(deltaEntry && deltaEntry.requirements.length === 1 && deltaEntry.requirements[0].name === "beta" &&
    deltaEntry.requirements[0].constraint === ">=0.2.0 <0.4.0", "delta range constraint missing: " + JSON.stringify(deltaEntry));
  assert(alphaEntry.installed === false && alphaEntry.update_available === false, "fresh repo should be uninstalled");

  // Search (name, Chinese description)
  const byName = await post("/api/packages", { q: "alp" });
  assert(byName.total === 1 && byName.packages[0].name === "alpha", "search by name failed");
  const byChinese = await post("/api/packages", { q: "搜索" });
  assert(byChinese.total === 1 && byChinese.packages[0].name === "gamma", "search by Chinese description failed");
  const noHit = await post("/api/packages", { q: "no-such-package" });
  assert(noHit.total === 0 && noHit.packages.length === 0, "search should be empty");

  // Dependency graph and update log endpoints.
  const graph0 = await post("/api/graph", {});
  assert(graph0.ok && graph0.total_nodes === 6 && graph0.total_edges === 4,
    "initial graph shape mismatch: " + JSON.stringify({ nodes: graph0.total_nodes, edges: graph0.total_edges }));
  const alphaBeta0 = graph0.edges.find((e) => e.from === "alpha" && e.to === "beta");
  const epsilonBeta0 = graph0.edges.find((e) => e.from === "epsilon" && e.to === "beta");
  assert(alphaBeta0 && alphaBeta0.constraint === "*" && alphaBeta0.status === "available" && alphaBeta0.installed === false,
    "alpha->beta initial edge mismatch: " + JSON.stringify(alphaBeta0));
  assert(epsilonBeta0 && epsilonBeta0.constraint === ">=9.0.0" && epsilonBeta0.status === "incompatible",
    "epsilon->beta initial edge mismatch: " + JSON.stringify(epsilonBeta0));
  assert(graph0.counts.available === 3 && graph0.counts.incompatible === 1 && graph0.counts.satisfied === 0,
    "initial graph counts mismatch: " + JSON.stringify(graph0.counts));
  const updates0 = await getJson("/api/updates");
  assert(updates0.ok && updates0.total === 0 && updates0.entries.length === 0, "fresh update log should be empty: " + JSON.stringify(updates0));

  // Install alpha: dependencies must be installed first from the repo.
  const installAlpha = await post("/api/install", { name: "alpha" });
  assert(installAlpha.ok && installAlpha.installed.name === "alpha", "install alpha failed: " + JSON.stringify(installAlpha));
  assert(installAlpha.installed.version === "0.1.0", "installed version mismatch");
  assert(installAlpha.installed.dependencies.length === 1 && installAlpha.installed.dependencies[0] === "beta", "beta dependency not installed: " + JSON.stringify(installAlpha));
  assert(fs.existsSync(path.join(packagesDir, "alpha", "chm.json")), "alpha not extracted");
  assert(fs.existsSync(path.join(packagesDir, "alpha", "lib", "util.chpp")), "nested alpha file not extracted");
  assert(fs.existsSync(path.join(packagesDir, "beta", "index.chpp")), "beta not extracted");
  const registry1 = JSON.parse(fs.readFileSync(path.join(packagesDir, ".chmm-registry.json"), "utf8"));
  assert(registry1.packages.alpha && registry1.packages.alpha.version === "0.1.0", "alpha registry missing");
  assert(registry1.packages.beta && registry1.packages.beta.import === "beta", "beta registry missing");
  assert(registry1.packages.alpha.source_type === "file", "registry source_type mismatch");

  const historyAfterInstall = await getJson("/api/history");
  assert(historyAfterInstall.ok && historyAfterInstall.total === 1, "install should write one history entry: " + JSON.stringify(historyAfterInstall));
  const installEntry = historyAfterInstall.entries[0];
  assert(installEntry.action === "install" && installEntry.name === "alpha" && installEntry.version === "0.1.0", "install history fields mismatch: " + JSON.stringify(installEntry));
  assert(Array.isArray(installEntry.dependencies) && installEntry.dependencies.length === 1 && installEntry.dependencies[0] === "beta", "install history dependencies missing: " + JSON.stringify(installEntry));
  assert(typeof installEntry.time === "number" && installEntry.time > 0, "install history time missing: " + JSON.stringify(installEntry));
  assert(fs.existsSync(path.join(packagesDir, ".chm-store-history.json")), "history file not written");

  const graph1 = await post("/api/graph", {});
  const alphaBeta1 = graph1.edges.find((e) => e.from === "alpha" && e.to === "beta");
  const epsilonBeta1 = graph1.edges.find((e) => e.from === "epsilon" && e.to === "beta");
  assert(alphaBeta1 && alphaBeta1.status === "satisfied" && alphaBeta1.installed === true && alphaBeta1.installed_version === "0.2.0",
    "alpha->beta after install mismatch: " + JSON.stringify(alphaBeta1));
  assert(epsilonBeta1 && epsilonBeta1.status === "unsatisfied", "epsilon->beta after install mismatch: " + JSON.stringify(epsilonBeta1));
  assert(graph1.counts.satisfied === 3 && graph1.counts.unsatisfied === 1, "graph counts after install mismatch: " + JSON.stringify(graph1.counts));

  const installedList = await getJson("/api/installed");
  assert(installedList.ok && installedList.packages.length === 2, "installed list should have 2 packages");
  const installedAlpha = installedList.packages.find((p) => p.name === "alpha");
  assert(installedAlpha && Array.isArray(installedAlpha.changelog) && installedAlpha.changelog[0] === "初始版本：搜索与安装。",
    "installed changelog missing: " + JSON.stringify(installedAlpha));

  // Repo switches to index.json (chm-studio integration) with alpha 0.2.0.
  const alpha2 = makePackage({
    name: "alpha",
    importName: "alpha",
    version: "0.2.0",
    description: "Second version in the local store.",
    requires: ["beta"],
    extraFiles: { "lib/util.chpp": "fn twice(x) { return x * 2 }\n" },
    changelog: ["更新到 0.2.0：新增 twice。", "修复依赖解析。"],
  });
  writeIndex([alpha2, beta, gamma, delta, consumer, epsilon]);
  const indexed = await post("/api/packages", { repo: repoDir });
  assert(indexed.ok && indexed.from_index === true && indexed.total === 6, "index.json should be used: " + JSON.stringify(indexed));
  const alphaIndexed = indexed.packages.find((p) => p.name === "alpha");
  assert(alphaIndexed && alphaIndexed.installed === true && alphaIndexed.installed_version === "0.1.0", "alpha installed state missing");
  assert(alphaIndexed.update_available === true && alphaIndexed.version === "0.2.0", "alpha update should be available");
  assert(Array.isArray(alphaIndexed.changelog) && alphaIndexed.changelog.length === 2 && alphaIndexed.changelog[0] === "更新到 0.2.0：新增 twice。",
    "indexed changelog missing: " + JSON.stringify(alphaIndexed.changelog));

  const updated = await post("/api/update", { name: "alpha" });
  assert(updated.ok && updated.updated.length === 1, "update alpha failed: " + JSON.stringify(updated));
  assert(updated.updated[0].from === "0.1.0" && updated.updated[0].to === "0.2.0", "update from/to mismatch");
  assert(fs.readFileSync(path.join(packagesDir, "alpha", "index.chpp"), "utf8").includes('"0.2.0"'), "alpha files not replaced");

  const historyAfterUpdate = await getJson("/api/history");
  assert(historyAfterUpdate.ok && historyAfterUpdate.total === 2, "update should append one history entry: " + JSON.stringify(historyAfterUpdate));
  assert(historyAfterUpdate.entries[0].action === "update" && historyAfterUpdate.entries[0].name === "alpha" && historyAfterUpdate.entries[0].from === "0.1.0" && historyAfterUpdate.entries[0].to === "0.2.0", "update history fields mismatch: " + JSON.stringify(historyAfterUpdate.entries[0]));
  const updates1 = await getJson("/api/updates");
  assert(updates1.ok && updates1.total === 1 && updates1.entries[0].name === "alpha" && updates1.entries[0].from === "0.1.0" && updates1.entries[0].to === "0.2.0",
    "update log after alpha update mismatch: " + JSON.stringify(updates1));
  assert(Array.isArray(updates1.entries[0].changelog) && updates1.entries[0].changelog.length === 2 && updates1.entries[0].changelog[1] === "修复依赖解析。",
    "update log changelog mismatch: " + JSON.stringify(updates1.entries[0]));
  const registry2 = JSON.parse(fs.readFileSync(path.join(packagesDir, ".chmm-registry.json"), "utf8"));
  assert(registry2.packages.alpha.version === "0.2.0", "alpha registry not updated");

  const upToDate = await post("/api/update", { name: "alpha" });
  assert(upToDate.ok && upToDate.updated.length === 0 && upToDate.skipped.length === 1, "already up-to-date should skip");
  const updateAll = await post("/api/update", {});
  assert(updateAll.ok && updateAll.updated.length === 0 && updateAll.errors.length === 0, "update all should be clean");
  const historyAfterNoop = await getJson("/api/history");
  assert(historyAfterNoop.total === 2, "skipped updates should not add history: " + historyAfterNoop.total);
  const updatesNoop = await getJson("/api/updates");
  assert(updatesNoop.total === 1, "skipped updates should not add update log entries: " + updatesNoop.total);

  // Version constraints on real installs: delta's range is satisfied by beta 0.2.0.
  const installDelta = await post("/api/install", { name: "delta" });
  assert(installDelta.ok && installDelta.installed.name === "delta", "install delta failed: " + JSON.stringify(installDelta));
  assert(installDelta.installed.dependencies.length === 0, "delta should reuse beta 0.2.0: " + JSON.stringify(installDelta));
  const installConsumer = await post("/api/install", { name: "consumer" });
  assert(installConsumer.ok && installConsumer.installed.name === "consumer", "install consumer failed: " + JSON.stringify(installConsumer));
  const epsilonTry = await post("/api/install", { name: "epsilon" });
  assert(epsilonTry.ok === false && /依赖版本不满足/.test(epsilonTry.error || ""), "epsilon should fail constraint check: " + JSON.stringify(epsilonTry));
  assert(!fs.existsSync(path.join(packagesDir, "epsilon")), "epsilon must not be installed");
  const historyAfterDelta = await getJson("/api/history");
  assert(historyAfterDelta.total === 4, "delta/consumer installs should add two history entries: " + historyAfterDelta.total);
  const installedAfterConstraints = await getJson("/api/installed");
  assert(installedAfterConstraints.packages.length === 4, "alpha/beta/delta/consumer should be installed");

  // Repository advances beta to 0.3.0. consumer pins beta <=0.2.0, so upgrades that need 0.3.0 must be rejected.
  const beta3 = makePackage({ name: "beta", importName: "beta", version: "0.3.0", description: "Next beta.", changelog: ["Beta 0.3.0：下一版。"] });
  const alpha3 = makePackage({
    name: "alpha",
    importName: "alpha",
    version: "0.3.0",
    description: "Needs beta 0.3.",
    requires: { beta: ">=0.3.0" },
    extraFiles: { "lib/util.chpp": "fn twice(x) { return x * 2 }\n" },
    changelog: ["0.3.0 需要 beta 0.3.0。"],
  });
  writeIndex([alpha3, beta3, gamma, delta, consumer, epsilon]);
  const conflictedIndex = await post("/api/packages", { repo: repoDir });
  assert(conflictedIndex.ok && conflictedIndex.total === 6, "conflict repo index should load");
  const updateBetaConflict = await post("/api/update", { name: "beta" });
  assert(updateBetaConflict.ok === false && /依赖冲突/.test(updateBetaConflict.error || ""), "beta update should be blocked by consumer: " + JSON.stringify(updateBetaConflict));
  assert(JSON.parse(fs.readFileSync(path.join(packagesDir, ".chmm-registry.json"), "utf8")).packages.beta.version === "0.2.0", "beta must stay at 0.2.0");
  const updateAlphaConflict = await post("/api/update", { name: "alpha" });
  assert(updateAlphaConflict.ok === false && /依赖冲突/.test(updateAlphaConflict.error || ""), "alpha update should be blocked by beta conflict: " + JSON.stringify(updateAlphaConflict));
  assert(fs.readFileSync(path.join(packagesDir, "alpha", "index.chpp"), "utf8").includes('"0.2.0"'), "alpha must stay at 0.2.0");
  const updateAllConflict = await post("/api/update", {});
  assert(updateAllConflict.ok && updateAllConflict.updated.length === 0 && updateAllConflict.errors.length >= 1, "update all should report conflicts: " + JSON.stringify(updateAllConflict));
  assert(updateAllConflict.errors.some((e) => /依赖冲突/.test(e.error || "")), "update all errors should mention dependency conflict");
  const historyAfterConflict = await getJson("/api/history");
  assert(historyAfterConflict.total === 4, "failed conflict updates should not add history: " + historyAfterConflict.total);
  const graphConflict = await post("/api/graph", {});
  const conflictNode = graphConflict.nodes.find((n) => n.name === "alpha");
  const conflictEdge = graphConflict.edges.find((e) => e.from === "alpha" && e.to === "beta");
  assert(conflictNode && conflictNode.installed_version === "0.2.0" && conflictNode.update_available === true,
    "graph alpha node after repo advance mismatch: " + JSON.stringify(conflictNode));
  assert(conflictEdge && conflictEdge.constraint === ">=0.3.0" && conflictEdge.status === "unsatisfied",
    "graph conflict edge mismatch: " + JSON.stringify(conflictEdge));
  assert(graphConflict.counts.satisfied === 2 && graphConflict.counts.unsatisfied === 2,
    "graph conflict counts mismatch: " + JSON.stringify(graphConflict.counts));
  const updatesConflict = await getJson("/api/updates");
  assert(updatesConflict.total === 1, "failed conflict updates should not add update log entries: " + updatesConflict.total);
  assert(Array.isArray(updatesConflict.entries[0].changelog) && updatesConflict.entries[0].changelog[0] === "更新到 0.2.0：新增 twice。",
    "update log changelog should follow the installed updated version: " + JSON.stringify(updatesConflict.entries[0]));

  // Uninstall alpha by name, then beta by import.
  const removeAlpha = await post("/api/uninstall", { name: "alpha" });
  assert(removeAlpha.ok && removeAlpha.removed.import === "alpha", "uninstall alpha failed: " + JSON.stringify(removeAlpha));
  assert(!fs.existsSync(path.join(packagesDir, "alpha")), "alpha dir still exists");
  const historyAfterUninstall = await getJson("/api/history");
  assert(historyAfterUninstall.total === 5 && historyAfterUninstall.entries[0].action === "uninstall" && historyAfterUninstall.entries[0].name === "alpha" && historyAfterUninstall.entries[0].version === "0.2.0", "uninstall history mismatch: " + JSON.stringify(historyAfterUninstall.entries[0]));
  const afterRemove = await getJson("/api/installed");
  assert(afterRemove.packages.length === 3, "beta/delta/consumer should remain installed");
  const removeDelta = await post("/api/uninstall", { name: "delta" });
  assert(removeDelta.ok && removeDelta.removed.name === "delta", "uninstall delta failed: " + JSON.stringify(removeDelta));
  const removeConsumer = await post("/api/uninstall", { import: "consumer" });
  assert(removeConsumer.ok && removeConsumer.removed.name === "consumer", "uninstall consumer failed: " + JSON.stringify(removeConsumer));
  const removeBeta = await post("/api/uninstall", { import: "beta" });
  assert(removeBeta.ok && removeBeta.removed.name === "beta", "uninstall beta by import failed: " + JSON.stringify(removeBeta));
  assert(!fs.existsSync(path.join(packagesDir, "beta")), "beta dir still exists");
  const afterCleanup = await getJson("/api/installed");
  assert(afterCleanup.packages.length === 0, "all test packages should be uninstalled");

  // Direct local .chm install.
  const directConstraintFail = await post("/api/install", { file: path.join(repoDir, epsilon.file) });
  assert(directConstraintFail.ok === false && /依赖版本不满足/.test(directConstraintFail.error || ""), "direct file install should enforce constraints: " + JSON.stringify(directConstraintFail));
  const direct = await post("/api/install", { file: path.join(repoDir, gamma.file) });
  assert(direct.ok && direct.installed.name === "gamma" && direct.installed.version === "1.0.0", "direct file install failed: " + JSON.stringify(direct));
  assert(fs.existsSync(path.join(packagesDir, "gamma", "index.chpp")), "gamma not extracted");
  const historyAfterDirect = await getJson("/api/history");
  assert(historyAfterDirect.total === 9 && historyAfterDirect.entries[0].action === "install" && historyAfterDirect.entries[0].name === "gamma" && historyAfterDirect.entries[0].source === "file", "direct file install history mismatch: " + JSON.stringify(historyAfterDirect.entries[0]));

  // Installed package no longer in the repo must still appear as an installed-only node.
  writeIndex([alpha3, beta3, delta, consumer, epsilon]);
  const graphInstalledOnly = await post("/api/graph", {});
  const gammaNode = graphInstalledOnly.nodes.find((n) => n.name === "gamma");
  assert(gammaNode && gammaNode.installed === true && gammaNode.in_repo === false && gammaNode.installed_version === "1.0.0",
    "installed-only graph node missing: " + JSON.stringify(gammaNode));

  // Graph path lookup: multi-hop, no path, same node, and missing parameters.
  const chainC = makePackage({ name: "chain-c", importName: "chain_c", version: "1.0.0", description: "Chain leaf." });
  const chainB = makePackage({ name: "chain-b", importName: "chain_b", version: "1.0.0", description: "Chain middle.", requires: ["chain-c"] });
  const chainA = makePackage({ name: "chain-a", importName: "chain_a", version: "1.0.0", description: "Chain root.", requires: ["chain-b"] });
  writeIndex([alpha3, beta3, delta, consumer, epsilon, chainA, chainB, chainC]);
  const pathFound = await post("/api/graph/path", { from: "chain-a", to: "chain-c" });
  assert(pathFound.ok && pathFound.found === true && pathFound.path.length === 3 && pathFound.path.join(">") === "chain-a>chain-b>chain-c",
    "multi-hop graph path mismatch: " + JSON.stringify(pathFound));
  assert(Array.isArray(pathFound.edges) && pathFound.edges.length === 2 && pathFound.edges[0].from === "chain-a" && pathFound.edges[1].to === "chain-c",
    "graph path edges mismatch: " + JSON.stringify(pathFound.edges));
  const pathNone = await post("/api/graph/path", { from: "chain-c", to: "chain-a" });
  assert(pathNone.ok && pathNone.found === false && pathNone.path.length === 0 && pathNone.edges.length === 0,
    "missing graph path mismatch: " + JSON.stringify(pathNone));
  const pathSame = await post("/api/graph/path", { from: "chain-a", to: "chain-a" });
  assert(pathSame.ok && pathSame.found === true && pathSame.path.length === 1 && pathSame.path[0] === "chain-a" && pathSame.edges.length === 0,
    "same-node graph path mismatch: " + JSON.stringify(pathSame));
  const pathMissingFrom = await post("/api/graph/path", { to: "chain-c" });
  assert(pathMissingFrom.ok === false && /from/.test(pathMissingFrom.error || ""), "path without from should fail: " + JSON.stringify(pathMissingFrom));
  const pathMissingTo = await post("/api/graph/path", { from: "chain-a" });
  assert(pathMissingTo.ok === false && /to/.test(pathMissingTo.error || ""), "path without to should fail: " + JSON.stringify(pathMissingTo));

  // Dependency graph export: JSON, DOT, Mermaid, default and invalid format.
  const graphBeforeExport = await post("/api/graph", {});
  const exportJson = await post("/api/graph/export", { format: "json" });
  assert(exportJson.ok && exportJson.format === "json" && exportJson.filename === "dependency-graph.json",
    "graph JSON export metadata mismatch: " + JSON.stringify(exportJson));
  const exportedGraph = JSON.parse(exportJson.content);
  assert(exportedGraph.total_nodes === graphBeforeExport.total_nodes && exportedGraph.total_edges === graphBeforeExport.total_edges &&
    exportedGraph.nodes.length === graphBeforeExport.nodes.length && exportedGraph.edges.length === graphBeforeExport.edges.length,
    "graph JSON export content mismatch");
  const exportDefault = await post("/api/graph/export", {});
  assert(exportDefault.ok && exportDefault.format === "json" && exportDefault.filename === "dependency-graph.json",
    "graph export should default to JSON: " + JSON.stringify(exportDefault));
  const exportDot = await post("/api/graph/export", { format: "dot" });
  assert(exportDot.ok && exportDot.format === "dot" && exportDot.filename === "dependency-graph.dot" &&
    exportDot.content.startsWith("digraph chronospp {") && exportDot.content.includes("rankdir=LR;") &&
    exportDot.content.includes('"chain-a" [label="chain-a v1.0.0"];') &&
    exportDot.content.includes('"chain-a" -> "chain-b" [label="* · 可安装"];') &&
    exportDot.content.trim().endsWith("}"),
    "graph DOT export mismatch: " + JSON.stringify(exportDot));
  const exportMermaid = await post("/api/graph/export", { format: "mermaid" });
  assert(exportMermaid.ok && exportMermaid.format === "mermaid" && exportMermaid.filename === "dependency-graph.mmd" &&
    exportMermaid.content.startsWith("flowchart LR") && exportMermaid.content.includes('"chain-a v1.0.0"') &&
    exportMermaid.content.includes('"chain-b v1.0.0"') && exportMermaid.content.includes("-->|* · 可安装|"),
    "graph Mermaid export mismatch: " + JSON.stringify(exportMermaid));
  const exportInvalid = await post("/api/graph/export", { format: "xml" });
  assert(exportInvalid.ok === false && /format/.test(exportInvalid.error || ""),
    "unsupported graph export format should fail: " + JSON.stringify(exportInvalid));

  // Error paths.
  const missing = await post("/api/install", { name: "nope" });
  assert(missing.ok === false && /仓库中找不到包/.test(missing.error || ""), "unknown package should fail: " + JSON.stringify(missing));
  const badUpdate = await post("/api/update", { name: "not-installed" });
  assert(badUpdate.ok === false && /未安装/.test(badUpdate.error || ""), "update of missing package should fail");
  const badUninstall = await post("/api/uninstall", { name: "not-installed" });
  assert(badUninstall.ok === false && /未安装/.test(badUninstall.error || ""), "uninstall of missing package should fail");
  const badJson = await fetch(base + "/api/install", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" });
  assert(badJson.status === 400, "malformed JSON should return 400");

  // History keeps at most the newest 100 entries.
  const seeded = {
    entries: Array.from({ length: 100 }, (_, i) => ({
      time: i + 1,
      action: "install",
      name: "old-" + i,
      import: "old-" + i,
      version: "1.0.0",
      from: "",
      to: "",
      source: "repo",
      dependencies: [],
    })),
  };
  fs.writeFileSync(path.join(packagesDir, ".chm-store-history.json"), JSON.stringify(seeded), "utf8");
  const trimInstall = await post("/api/install", { file: path.join(repoDir, gamma.file) });
  assert(trimInstall.ok, "history cap reinstall gamma failed: " + JSON.stringify(trimInstall));
  const trimmedHistory = await getJson("/api/history");
  assert(trimmedHistory.total === 100 && trimmedHistory.entries[0].name === "gamma" && trimmedHistory.entries[99].name === "old-1",
    "history cap should keep the newest 100 entries: " + JSON.stringify({ total: trimmedHistory.total, first: trimmedHistory.entries[0], last: trimmedHistory.entries[99] }));

  // A corrupt history file must not break the store; it is reset to empty.
  fs.writeFileSync(path.join(packagesDir, ".chm-store-history.json"), "{not json", "utf8");
  const historyCorrupt = await getJson("/api/history");
  assert(historyCorrupt.ok && historyCorrupt.total === 0, "corrupt history should reset to empty: " + JSON.stringify(historyCorrupt));

  // CLI one-shot commands (separate packages dir, same repo fixtures).
  fs.mkdirSync(cliPackagesDir, { recursive: true });
  const cliVersion = runCli(["--version"]);
  assert(cliVersion.status === 0 && (cliVersion.stdout || "").includes("chm-store 0.8.0"), "CLI --version failed: " + JSON.stringify(cliVersion));
  const cliHelp = runCli(["--help"]);
  assert(cliHelp.status === 0 && (cliHelp.stdout || "").includes("用法:") && (cliHelp.stdout || "").includes("uninstall") && (cliHelp.stdout || "").includes("history"), "CLI --help failed: " + JSON.stringify(cliHelp));
  const cliEmpty = runCli(["--packages", cliPackagesDir, "list"]);
  assert(cliEmpty.status === 0 && (cliEmpty.stdout || "").includes("未安装任何包"), "CLI list empty failed: " + JSON.stringify(cliEmpty));
  const cliHistoryEmpty = runCli(["--packages", cliPackagesDir, "history"]);
  assert(cliHistoryEmpty.status === 0 && (cliHistoryEmpty.stdout || "").includes("暂无操作历史"), "CLI history empty failed: " + JSON.stringify(cliHistoryEmpty));
  const cliSearch = runCli(["--repo", repoDir, "--packages", cliPackagesDir, "search", "alpha"]);
  assert(cliSearch.status === 0 && (cliSearch.stdout || "").includes("alpha 0.3.0") && (cliSearch.stdout || "").includes("找到 1 个包"), "CLI search failed: " + JSON.stringify(cliSearch));
  const cliInstall = runCli(["--repo", repoDir, "--packages", cliPackagesDir, "install", "alpha"]);
  assert(cliInstall.status === 0 && (cliInstall.stdout || "").includes("已安装 alpha 0.3.0") && (cliInstall.stdout || "").includes("同时安装依赖: beta"), "CLI install alpha failed: " + JSON.stringify(cliInstall));
  assert(fs.existsSync(path.join(cliPackagesDir, "alpha", "chm.json")) && fs.existsSync(path.join(cliPackagesDir, "beta", "index.chpp")), "CLI install did not extract dependency files");
  const cliHistoryInstall = runCli(["--packages", cliPackagesDir, "history"]);
  assert(cliHistoryInstall.status === 0 && (cliHistoryInstall.stdout || "").includes("安装 alpha 0.3.0") && (cliHistoryInstall.stdout || "").includes("依赖: beta"), "CLI history after install failed: " + JSON.stringify(cliHistoryInstall));
  const cliList = runCli(["--packages", cliPackagesDir, "list"]);
  assert(cliList.status === 0 && (cliList.stdout || "").includes("alpha") && (cliList.stdout || "").includes("beta"), "CLI list failed: " + JSON.stringify(cliList));
  const cliUpdate = runCli(["--repo", repoDir, "--packages", cliPackagesDir, "update", "alpha"]);
  assert(cliUpdate.status === 0 && (cliUpdate.stdout || "").includes("已是最新版本"), "CLI update up-to-date failed: " + JSON.stringify(cliUpdate));
  const cliUninstall = runCli(["--packages", cliPackagesDir, "uninstall", "alpha"]);
  assert(cliUninstall.status === 0 && (cliUninstall.stdout || "").includes("已卸载 alpha 0.3.0"), "CLI uninstall failed: " + JSON.stringify(cliUninstall));
  assert(!fs.existsSync(path.join(cliPackagesDir, "alpha")), "CLI uninstall did not remove alpha");
  const cliHistoryUninstall = runCli(["--packages", cliPackagesDir, "history"]);
  assert(cliHistoryUninstall.status === 0 && (cliHistoryUninstall.stdout || "").includes("卸载 alpha 0.3.0") && (cliHistoryUninstall.stdout || "").includes("安装 alpha 0.3.0"), "CLI history after uninstall failed: " + JSON.stringify(cliHistoryUninstall));
  const cliDirect = runCli(["--repo", repoDir, "--packages", cliPackagesDir, "install", path.join(repoDir, gamma.file)]);
  assert(cliDirect.status === 0 && (cliDirect.stdout || "").includes("已安装 gamma 1.0.0"), "CLI direct file install failed: " + JSON.stringify(cliDirect));
  const cliHistoryDirect = runCli(["--packages", cliPackagesDir, "history"]);
  assert(cliHistoryDirect.status === 0 && (cliHistoryDirect.stdout || "").includes("安装 gamma 1.0.0") && (cliHistoryDirect.stdout || "").includes("[本地文件]"), "CLI history after direct file install failed: " + JSON.stringify(cliHistoryDirect));
  assert(fs.existsSync(path.join(cliPackagesDir, ".chm-store-history.json")), "CLI history file not written");
  const cliBad = runCli(["--repo", repoDir, "--packages", cliPackagesDir, "install", "nope"]);
  assert(cliBad.status !== 0, "CLI unknown package should fail: " + JSON.stringify(cliBad));
  const cliBadUpdate = runCli(["--repo", repoDir, "--packages", cliPackagesDir, "update", "not-installed"]);
  assert(cliBadUpdate.status !== 0, "CLI update of missing package should fail: " + JSON.stringify(cliBadUpdate));

  console.log(`PASS chm-store smoke [${mode}]: health/ui/constraints/scan/index/search/graph/graph-path/graph-export/updates/changelog/install+deps+constraints/conflicts/update/update-all/uninstall/direct-file/history/errors/cli`);
  console.log("repo=" + repoDir + " packages=" + packagesDir);
} catch (err) {
  console.error("FAIL chm-store smoke [" + mode + "]: " + err.message);
  if (err.stack) console.error(err.stack);
  console.error("--- server log ---\n" + serverLog);
  process.exitCode = 1;
} finally {
  server.kill();
  await sleep(200);
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch {}
}
