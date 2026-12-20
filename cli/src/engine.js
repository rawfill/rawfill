// Local models run on llama.cpp, fetched from its own GitHub release. Version, size and SHA-256 are pinned here.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { access, mkdir, readdir, rename, rm } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { download } from './download.js';
import { HOME } from './machine.js';
import { Oops } from './ui.js';

const TAG = 'b13407';
const FILE = `llama-${TAG}-bin-macos-arm64.tar.gz`;
const ENGINE = { url: `https://github.com/ggml-org/llama.cpp/releases/download/${TAG}/${FILE}`, size: 17717677, sha256: 'bba429332ca6a3f5f3f08b071998f5157049c3fd9dedfd4cf3da2d31ebe2ac5d' };
const DIR = path.join(HOME, 'engine', TAG);

async function locate(dir) {
  const all = await readdir(dir, { recursive: true }).catch(() => []);
  const hit = all.find(f => path.basename(f) === 'llama-server');
  return hit ? path.join(dir, hit) : null;
}

export async function engine() {
  const ready = await locate(DIR);
  if (ready) return ready;
  const archive = path.join(HOME, 'engine', FILE), tmp = DIR + '.new';
  await download(ENGINE.url, archive, { ...ENGINE, label: 'Engine' });
  await rm(tmp, { recursive: true, force: true });
  await mkdir(tmp, { recursive: true });
  await promisify(execFile)('/usr/bin/tar', ['-xzf', archive, '-C', tmp]);
  await rename(tmp, DIR);
  await rm(archive, { force: true });
  const bin = await locate(DIR);
  if (!bin) throw new Oops('The engine did not unpack correctly.');
  return bin;
}

// Port 0 means any free one.
const takePort = want => new Promise((resolve, reject) => {
  const s = net.createServer().once('error', () => reject(new Oops(`Port ${want} is already in use. Choose another with --port.`))).listen(want, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

// Starts the model on 127.0.0.1 only, behind a random key, so other apps and web pages cannot use it.
export async function start(file, { context = 8192, port = 0, think = false, key = randomBytes(24).toString('hex') } = {}) {
  await access(file);
  const bin = await engine();
  port = await takePort(port);
  // Small models can think in circles and never answer, so thinking is off unless asked for, and then limited.
  const thinking = think ? ['--reasoning', 'on', '--reasoning-budget', '2048'] : ['--reasoning', 'off'];
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, LLAMA_API_KEY: key };
  const child = spawn(bin, ['-m', file, '--host', '127.0.0.1', '--port', String(port), '-c', String(context), '-np', '1', '--offline', '--no-webui', ...thinking], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '', over = false;
  const keep = d => { log = (log + d).slice(-6000); };
  child.stdout.on('data', keep); child.stderr.on('data', keep);
  child.on('error', err => { over = true; log += err.message; });
  child.on('exit', () => { over = true; });
  const stop = () => { if (!over) child.kill(); };
  process.on('exit', stop);
  const url = `http://127.0.0.1:${port}`;
  for (const until = Date.now() + 300_000; ;) {
    if (over || Date.now() > until) {
      stop();
      if (process.env.RAWFILL_DEBUG) console.error(log);
      throw new Oops(/unknown model architecture/i.test(log) ? 'The engine does not support this kind of model yet.'
        : /out of memory|insufficient memory|failed to allocate/i.test(log) ? 'There is not enough free memory for this model. Close some apps or pick a smaller one.'
        : 'The model would not start. Run again with RAWFILL_DEBUG=1 to see why.');
    }
    const ok = await fetch(url + '/health', { signal: AbortSignal.timeout(2000) }).then(r => r.ok, () => false);
    if (ok && !over) break;
    await new Promise(r => setTimeout(r, 200));
  }
  return { url: url + '/v1', key, child, stop };
}
