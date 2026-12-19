#!/usr/bin/env node
// One-click launcher for Relay. Started by "Start Relay.command" (macOS),
// "Start Relay.bat" (Windows) or `npm run app`.
//
// It installs dependencies on first run, creates .env.local with a password,
// rebuilds when the code has changed, starts the server, and opens the browser.
// If Relay is already running it just opens the browser.

import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);

const isWin = process.platform === "win32";
const npm = isWin ? "npm.cmd" : "npm";
const bold = (s) => `\x1b[1m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const step = (s) => console.log(`${green("›")} ${s}`);

function fail(message) {
  console.error(`\n\x1b[31m✖ ${message}\x1b[0m\n`);
  process.exit(1);
}

function run(cmd, args, label) {
  step(label);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: isWin });
  if (r.status !== 0) fail(`${label} failed. See the messages above.`);
}

// ── 1. Node version ──────────────────────────────────────────────
const major = Number(process.versions.node.split(".")[0]);
if (major < 22) fail(`Relay needs Node.js 22 or newer (you have ${process.versions.node}). Install the LTS version from https://nodejs.org and try again.`);

console.log(`\n${bold("Relay")} ${dim("— one post, every platform")}\n`);

// ── 2. Settings file with a password ─────────────────────────────
const envFile = path.join(ROOT, ".env.local");
let firstRun = false;
if (!fs.existsSync(envFile)) {
  firstRun = true;
  const words = ["amber", "brisk", "cedar", "delta", "ember", "fable", "grove", "harbor", "ivory", "juniper", "kite", "lumen", "maple", "nova", "orbit", "pine", "quartz", "river", "sable", "tidal", "umber", "vivid", "willow", "zephyr"];
  const pick = () => words[crypto.randomInt(words.length)];
  const password = `${pick()}-${pick()}-${pick()}-${crypto.randomInt(10, 100)}`;
  const template = fs.existsSync(".env.example") ? fs.readFileSync(".env.example", "utf8") : "";
  const env = template
    .replace(/^APP_PASSWORD=.*$/m, `APP_PASSWORD=${password}`)
    .replace(/^APP_SECRET=.*$/m, `APP_SECRET=${crypto.randomBytes(48).toString("base64url")}`);
  fs.writeFileSync(envFile, env || `APP_PASSWORD=${password}\n`, { mode: 0o600 });
  step(`Created your settings file ${dim("(.env.local)")}`);
}

function readEnv() {
  const out = {};
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}
const envVars = readEnv();

// ── 3. Dependencies ──────────────────────────────────────────────
const lock = path.join(ROOT, "package-lock.json");
const installedMarker = path.join(ROOT, "node_modules", ".package-lock.json");
const needsInstall =
  !fs.existsSync(path.join(ROOT, "node_modules", "next")) ||
  !fs.existsSync(installedMarker) ||
  (fs.existsSync(lock) && fs.statSync(lock).mtimeMs > fs.statSync(installedMarker).mtimeMs + 1000);
if (needsInstall) run(npm, ["install", "--no-audit", "--no-fund"], "Installing (first run only, takes a minute)…");

// ── 4. Build when the code changed since the last build ──────────
function newestMtime(dir) {
  let newest = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    newest = Math.max(newest, entry.isDirectory() ? newestMtime(p) : fs.statSync(p).mtimeMs);
  }
  return newest;
}
const buildId = path.join(ROOT, ".next", "BUILD_ID");
const sourceTime = Math.max(
  newestMtime(path.join(ROOT, "src")),
  ...["package.json", "package-lock.json", "next.config.ts", "postcss.config.mjs"].filter((f) => fs.existsSync(f)).map((f) => fs.statSync(f).mtimeMs),
);
if (!fs.existsSync(buildId) || fs.statSync(buildId).mtimeMs < sourceTime) run(npm, ["run", "build"], "Preparing the app (only after updates)…");

// ── 5. Port: reuse a running Relay, or find a free port ──────────
async function isRelayAt(port) {
  try {
    const res = await fetch(`http://localhost:${port}/login`, { signal: AbortSignal.timeout(1500) });
    return res.ok && (await res.text()).includes("Relay");
  } catch {
    return false;
  }
}

function isFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer().once("error", () => resolve(false)).once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port);
  });
}

function openBrowser(url) {
  if (process.env.RELAY_NO_BROWSER) return;
  const cmd = process.platform === "darwin" ? "open" : isWin ? "cmd" : "xdg-open";
  const args = isWin ? ["/c", "start", "", url] : [url];
  try {
    spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch {
    /* no browser available; the URL is printed instead */
  }
}

const preferred = Number(process.env.PORT || 3000);
if (await isRelayAt(preferred)) {
  step(`Relay is already running. Opening ${bold(`http://localhost:${preferred}`)}`);
  openBrowser(`http://localhost:${preferred}`);
  process.exit(0);
}
let port = preferred;
while (!(await isFree(port))) port++;
const url = `http://localhost:${port}`;

// Keep OAuth redirects pointing at the local port unless a public URL is configured.
const childEnv = { ...process.env, PORT: String(port) };
if (!envVars.APP_URL || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(envVars.APP_URL)) childEnv.APP_URL = url;

// ── 6. Start and open ────────────────────────────────────────────
step("Starting Relay…");
const nextBin = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
const server = spawn(process.execPath, [nextBin, "start", "-p", String(port)], { env: childEnv, stdio: ["ignore", "pipe", "pipe"] });
fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
const log = fs.createWriteStream(path.join(ROOT, "data", "relay.log"), { flags: "a" });
server.stdout.pipe(log);
server.stderr.pipe(log);
server.stderr.on("data", (d) => process.stderr.write(dim(String(d))));

const deadline = Date.now() + 60_000;
while (!(await isRelayAt(port))) {
  if (server.exitCode !== null) fail("Relay stopped while starting. Details are in data/relay.log.");
  if (Date.now() > deadline) fail("Relay took too long to start. Details are in data/relay.log.");
  await new Promise((r) => setTimeout(r, 300));
}

console.log(`
${green("✔")} ${bold("Relay is running")} at ${bold(url)}
${firstRun ? `\n  Your password: ${bold(envVars.APP_PASSWORD)}\n  ${dim("(saved in .env.local, where you can change it)")}\n` : ""}
  ${dim("Keep this window open while you use Relay. Close it, or press Ctrl+C, to stop.")}
  ${dim("Scheduled posts only go out while Relay is running.")}
`);
openBrowser(url);

const stop = () => {
  server.kill("SIGTERM");
  setTimeout(() => process.exit(0), 1500).unref();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("SIGHUP", stop);
server.on("exit", (code) => {
  if (code && code !== 0) console.error(`Relay stopped (code ${code}). Details are in data/relay.log.`);
  process.exit(code ?? 0);
});
