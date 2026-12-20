// The Cold storage list comes from Rawfill. Model files come straight from each maker's page on Hugging Face.
import path from 'node:path';
import { fit } from './machine.js';
import { SITE } from './site.js';
import { Oops } from './ui.js';

const HUB = 'https://huggingface.co';
const ID = /^[\w][\w.-]*\/[\w][\w.-]*$/;

export async function getJson(url, what) {
  let res;
  try { res = await fetch(url, { signal: AbortSignal.timeout(30_000) }); }
  catch { throw new Oops(`Could not reach ${what}. Check the connection.`); }
  if (res.status === 401 || res.status === 403) throw new Oops('This maker wants people to sign in on Hugging Face first, so the file cannot be fetched from here.');
  if (res.status === 404) throw new Oops('That model is gone from Hugging Face.');
  if (!res.ok) throw new Oops(`${what} answered with an error (${res.status}). Try again in a minute.`);
  return res.json();
}

// Roughly 0.62 bytes per parameter at the common 4-bit quantization.
export function guess(m) {
  const x = /^([\d.]+)([BM])$/i.exec(m.size || '');
  return x ? Number(x[1]) * (x[2].toUpperCase() === 'B' ? 1e9 : 1e6) * 0.62 : null;
}

export async function coldStorage(limit) {
  const { models } = await getJson(SITE + '/api/local', 'Rawfill');
  if (!Array.isArray(models)) throw new Oops('Rawfill sent a list this version does not understand.');
  return models.filter(m => m && m.gguf && ['text', 'vision'].includes(m.kind) && ID.test(m.id || '') && !/encoder/i.test(m.name || ''))
    .map(m => { const bytes = guess(m); return { ...m, bytes, fit: bytes ? fit(bytes, limit) : 'unknown' }; })
    .sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
}

export const matches = (list, text) => {
  const words = text.toLowerCase().split(/[\s/]+/).filter(Boolean);
  return list.filter(m => words.every(w => m.id.toLowerCase().includes(w)));
};

// An exact id, or else the most downloaded match that fits this machine.
export function choose(list, text) {
  const exact = list.find(m => m.id.toLowerCase() === text.toLowerCase());
  if (exact) return exact;
  const found = matches(list, text);
  return found.find(m => m.fit === 'good') || found.find(m => m.fit === 'tight') || found[0] || (ID.test(text) ? { id: text } : null);
}

const QUALITY = ['Q4_K_M', 'Q4_K_S', 'IQ4_XS', 'IQ4_NL', 'Q4_0', 'Q4_K_L', 'Q5_K_M', 'Q5_K_S', 'Q6_K', 'Q8_0', 'IQ3_M', 'Q3_K_L', 'Q3_K_M', 'IQ3_S', 'Q3_K_S', 'IQ3_XS', 'IQ3_XXS', 'Q2_K', 'IQ2_M'];
const quantOf = name => /(?:^|[-_.])(I?Q\d(?:_[A-Z0-9]+)*|BF16|F16|F32)(?=$|[-_.])/i.exec(name)?.[1].toUpperCase() || null;

// Groups a repository's files into quantizations. Big ones are split into numbered parts.
export function versions(files) {
  const groups = new Map();
  for (const f of files) {
    const p = f.path;
    if (!/\.gguf$/i.test(p) || p.split('/').some(s => !s || s.startsWith('.')) || /mmproj|imatrix/i.test(p) || /(^|[-_/])(mtp|draft)([-_.]|$)/i.test(p) && !quantOf(path.basename(p, '.gguf'))) continue;
    const part = /^(.*)-(\d{5})-of-(\d{5})\.gguf$/i.exec(p);
    const key = part ? part[1] : p.replace(/\.gguf$/i, '');
    if (!groups.has(key)) groups.set(key, { name: path.basename(key), quant: quantOf(path.basename(key)), parts: part ? Number(part[3]) : 1, files: [], bytes: 0 });
    const g = groups.get(key);
    g.files.push({ path: p, size: f.size, sha256: f.lfs?.oid || null });
    g.bytes += f.size;
  }
  return [...groups.values()].filter(g => g.files.length === g.parts && g.files.every(f => /^[0-9a-f]{64}$/.test(f.sha256 || '')))
    .map(g => ({ ...g, files: g.files.sort((a, b) => a.path < b.path ? -1 : 1) }));
}

export function pickVersion(list, limit, quant) {
  if (quant) return list.find(v => v.quant === quant.toUpperCase()) || null;
  const ranked = list.filter(v => QUALITY.includes(v.quant)).sort((a, b) => QUALITY.indexOf(a.quant) - QUALITY.indexOf(b.quant) || a.name.length - b.name.length);
  return ranked.find(v => fit(v.bytes, limit) === 'good') || ranked.find(v => fit(v.bytes, limit) === 'tight') || ranked.sort((a, b) => a.bytes - b.bytes)[0] || list.sort((a, b) => a.bytes - b.bytes)[0] || null;
}

export async function details(id) {
  const info = await getJson(`${HUB}/api/models/${id}`, 'Hugging Face');
  if (!/^[0-9a-f]{40}$/.test(info.sha || '')) throw new Oops('Hugging Face did not say which revision of this model is current.');
  const files = await getJson(`${HUB}/api/models/${id}/tree/${info.sha}?recursive=1`, 'Hugging Face');
  const tag = (info.tags || []).find(t => t.startsWith('license:'));
  return { id, sha: info.sha, license: tag ? tag.slice(8) : null, versions: versions(files) };
}

export const fileUrl = (id, sha, file) => `${HUB}/${id}/resolve/${sha}/${file.split('/').map(encodeURIComponent).join('/')}`;
