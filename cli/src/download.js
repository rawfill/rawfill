import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { Oops, progress } from './ui.js';

const sizeOf = f => stat(f).then(s => s.size, () => 0);

// Writes to a .part file, resumes where it stopped, and keeps the file only when its SHA-256 matches.
export async function download(url, file, { size, sha256, label }) {
  if (await sizeOf(file) === size) return;
  await mkdir(path.dirname(file), { recursive: true });
  const part = file + '.part', show = progress(label, size);
  let have = await sizeOf(part);
  if (have > size) { await unlink(part); have = 0; }
  const hash = createHash('sha256');
  if (have) for await (const c of createReadStream(part)) hash.update(c);

  for (let tries = 0; have < size;) {
    const before = have;
    const stall = new AbortController();
    let timer = setTimeout(() => stall.abort(), 30_000);
    try {
      const res = await fetch(url, { headers: have ? { range: `bytes=${have}-` } : {}, signal: stall.signal });
      if (res.status === 401 || res.status === 403) throw new Oops('This maker wants people to sign in on Hugging Face first, so the file cannot be fetched from here.');
      if (res.status !== (have ? 206 : 200)) throw new Error(`status ${res.status}`);
      const out = await open(part, have ? 'a' : 'w');
      try {
        for await (const c of res.body) {
          clearTimeout(timer); timer = setTimeout(() => stall.abort(), 30_000);
          if (have + c.length > size) throw new Oops('The file is larger than it should be, so the download was stopped.');
          await out.writeFile(c); hash.update(c); have += c.length; show(have);
        }
      } finally { await out.close(); }
      if (have < size) throw new Error('cut off');
    } catch (err) {
      if (err.friendly) throw err;
      if (['ENOSPC', 'EACCES', 'EPERM'].includes(err.code)) throw new Oops(err.code === 'ENOSPC' ? 'The disk is full.' : `Cannot write to ${path.dirname(file)}.`);
      // A partly written chunk would spoil the checksum, so the file and the count have to agree.
      if (await sizeOf(part) !== have) throw new Oops('The download stopped halfway. Run the same command to continue.');
      tries = have > before ? 0 : tries + 1;
      if (tries >= 5) throw new Oops('The download keeps stopping. Run the same command later and it continues from here.');
      await new Promise(r => setTimeout(r, 1000 * 2 ** tries));
    } finally { clearTimeout(timer); }
  }
  show(size, true);
  if (hash.digest('hex') !== sha256) { await unlink(part); throw new Oops('The file does not match its checksum, so it was thrown away. Try again.'); }
  await rename(part, file);
}
