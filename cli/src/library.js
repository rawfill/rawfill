// Models on this machine live in ~/.rawfill/models/<maker>/<model>, each with a small rawfill.json next to the file.
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { coldStorage, choose, details, fileUrl, pickVersion } from './coldstorage.js';
import { download } from './download.js';
import { fit, HOME } from './machine.js';
import { bold, confirm, dim, Oops, safe, size } from './ui.js';

const ROOT = path.join(HOME, 'models');

export async function installed() {
  const out = [];
  for (const maker of await readdir(ROOT).catch(() => [])) for (const name of await readdir(path.join(ROOT, maker)).catch(() => [])) {
    const dir = path.join(ROOT, maker, name);
    try { const m = JSON.parse(await readFile(path.join(dir, 'rawfill.json'), 'utf8')); out.push({ ...m, dir, file: path.join(dir, m.file) }); } catch {}
  }
  return out;
}

export function findInstalled(list, text) {
  const t = text.toLowerCase(), words = t.split(/[\s/]+/).filter(Boolean);
  return list.find(m => m.id.toLowerCase() === t) || list.find(m => words.every(w => m.id.toLowerCase().includes(w)));
}

export async function pull(text, box, { yes, quant } = {}) {
  const m = choose(await coldStorage(box.budget), text);
  if (!m) throw new Oops(`Nothing in Cold storage matches "${safe(text)}". Try: rawfill list`);
  const d = await details(m.id);
  const v = pickVersion(d.versions, box.budget, quant);
  if (!v) throw new Oops(quant ? `There is no ${safe(quant)} file. On offer: ${[...new Set(d.versions.map(x => x.quant).filter(Boolean))].join(', ') || 'none'}` : 'This model has no GGUF file the engine can run.');
  const how = fit(v.bytes, box.budget);
  console.log(`${bold(d.id)}\n${dim(`${size(v.bytes)} · ${v.quant || 'single file'} · licence: ${safe(d.license || 'not stated')}`)}`);
  if (how === 'big') throw new Oops(`This one needs more memory than this Mac can give it (${size(box.budget)}). Try: rawfill list`);
  if (how === 'tight') console.log('It fits, just. Close other big apps first.');
  if (v.bytes + 2e9 > box.disk) throw new Oops(`Not enough disk space: it needs ${size(v.bytes)} and ${size(box.disk)} is free.`);
  if (!await confirm('Download it?', yes)) throw new Oops('Nothing was downloaded.');
  const dir = path.join(ROOT, ...d.id.split('/'));
  for (const [i, f] of v.files.entries()) {
    await download(fileUrl(d.id, d.sha, f.path), path.join(dir, path.basename(f.path)), { size: f.size, sha256: f.sha256, label: v.files.length > 1 ? `Part ${i + 1} of ${v.files.length}` : 'Model' });
  }
  const file = path.basename(v.files[0].path);
  await writeFile(path.join(dir, 'rawfill.json'), JSON.stringify({ id: d.id, file, quant: v.quant, bytes: v.bytes, license: d.license, revision: d.sha }, null, 2) + '\n');
  return { id: d.id, file: path.join(dir, file), bytes: v.bytes };
}

export const remove = m => rm(m.dir, { recursive: true });
