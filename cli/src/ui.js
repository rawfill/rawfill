import readline from 'node:readline/promises';

const on = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = code => s => on ? `\x1b[${code}m${s}\x1b[0m` : String(s);
export const dim = paint('2');
export const bold = paint('1');
export const lime = paint('38;5;149');

// Text that came from the network or from a model must never reach the terminal as control codes.
export const safe = s => String(s ?? '').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
export const size = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB';
export const short = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);

export class Oops extends Error { friendly = true; }

export async function confirm(question, yes) {
  if (yes) return true;
  if (!process.stdin.isTTY) throw new Oops('Add --yes to go ahead without the question.');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try { return /^(y|yes)?$/i.test((await rl.question(`${question} ${dim('[Y/n]')} `)).trim()); }
  finally { rl.close(); }
}

export function progress(label, total) {
  let last = 0, mark = 0, at = Date.now(), speed = 0;
  return (done, end) => {
    const t = Date.now();
    if (!end && t - last < 250) return;
    if (t - at > 1000) { speed = (done - mark) / ((t - at) / 1000); mark = done; at = t; }
    last = t;
    if (!process.stdout.isTTY) { if (end) console.log(`${label} ${size(done)}`); return; }
    const left = speed > 0 && !end ? `  ${Math.ceil((total - done) / speed / 60)} min left` : '';
    const w = 24, n = Math.min(w, Math.round(done / total * w));
    process.stdout.write(`\r\x1b[K${label} ${lime('━'.repeat(n))}${dim('━'.repeat(w - n))} ${size(done)} of ${size(total)}${speed > 0 && !end ? `  ${size(speed)}/s` : ''}${left}${end ? '\n' : ''}`);
  };
}
