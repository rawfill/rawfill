import { parseArgs } from 'node:util';
import { converse, reply } from './chat.js';
import { coldStorage, matches } from './coldstorage.js';
import { start } from './engine.js';
import { findInstalled, installed, pull, remove } from './library.js';
import { local, machine, supported } from './machine.js';
import { API, SITE } from './site.js';
import { bold, confirm, dim, lime, Oops, safe, short, size } from './ui.js';

const HELP = `${bold('Rawfill')}  uncensored open models on this Mac, hosted models from the Book

  rawfill check                 what this Mac can run
  rawfill list [words]          Cold storage models that fit this Mac
  rawfill run <model>           download if needed, then chat
  rawfill run <model> "text"    one question, one answer
  rawfill pull <model>          download only
  rawfill serve <model>         a local chat completions API for your apps
  rawfill installed             models on this Mac
  rawfill rm <model>            delete a model
  rawfill run <id> --cloud      a hosted model from the Book, on your credit

A few words of the name are enough: rawfill run qwen 9b

  --all            also list models that are too big for this Mac
  --quant Q5_K_M   pick a quantization
  --context 16384  context window in tokens (default 8192)
  --think          let the model think before it answers (slower)
  --port 8686      port for rawfill serve
  --cloud          hosted model, needs RAWFILL_API_KEY (make one at ${SITE}/keys)
  --yes            skip the question before a download or delete`;

const FIT = { good: 'runs well', tight: 'tight fit', big: 'too big', unknown: 'size unknown' };
const whole = (v, name, min, max) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) throw new Oops(`--${name} takes a whole number from ${min} to ${max}.`); return n; };

export async function main(argv) {
  let args;
  try {
    args = parseArgs({ args: argv, allowPositionals: true, options: {
      all: { type: 'boolean' }, cloud: { type: 'boolean' }, think: { type: 'boolean' }, yes: { type: 'boolean', short: 'y' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
      quant: { type: 'string' }, context: { type: 'string', default: '8192' }, port: { type: 'string', default: '8686' },
    } });
  } catch (err) { throw new Oops(err.message.split('. ')[0] + '. Try: rawfill --help'); }
  const { values: o, positionals: [cmd, ...rest] } = args;
  if (o.version) { const { default: p } = await import('../package.json', { with: { type: 'json' } }); return console.log(p.version); }
  if (!cmd || o.help || cmd === 'help') return console.log(HELP);
  const context = whole(o.context, 'context', 512, 1048576), port = whole(o.port, 'port', 1024, 65535);
  const need = () => { if (!rest.length) throw new Oops(`Which model? Try: rawfill ${cmd} qwen 9b`); return rest.join(' '); };

  if (cmd === 'run' && o.cloud) return cloud(rest);

  if (cmd === 'check') {
    const box = machine();
    console.log(`${bold(box.chip)}\nMemory         ${Math.round(box.memory / 2 ** 30)} GB, about ${size(box.budget)} of it for models\nDisk free      ${size(box.disk)}`);
    const list = await coldStorage(box.budget);
    if (!local()) {
      console.log(`Cold storage   ${list.length} ready-to-run models listed`);
      console.log(`\nLocal models need a Mac with Apple silicon, so this one runs hosted models only:\n  export RAWFILL_API_KEY=your_key\n  rawfill run <model id from ${SITE}/book> --cloud`);
      return;
    }
    const ok = list.filter(m => m.fit === 'good' || m.fit === 'tight');
    console.log(`Cold storage   ${ok.length} of ${list.length} ready-to-run models fit this Mac`);
    if (ok[0]) console.log(`\nMost downloaded that fits:\n  rawfill run ${ok[0].id}`);
    return;
  }

  supported();
  const box = machine();

  if (cmd === 'list') {
    let list = await coldStorage(box.budget);
    if (rest.length) list = matches(list, rest.join(' '));
    const shown = list.filter(m => o.all || m.fit === 'good' || m.fit === 'tight').slice(0, 30);
    if (!shown.length) return console.log(list.length ? 'Those are too big for this Mac. Add --all to see them anyway.' : 'Nothing matches.');
    for (const m of shown) console.log(`${bold(m.id)}\n  ${dim(`${m.size || '?'} · ${m.bytes ? 'about ' + size(m.bytes) : 'size unknown'} · ${short(m.downloads || 0)} downloads · `)}${m.fit === 'good' ? lime(FIT.good) : dim(FIT[m.fit])}`);
    return console.log(dim('\nThe makers call these uncensored. Rawfill fill-tests hosted models on the Book, not these local files.'));
  }
  if (cmd === 'installed') {
    const list = await installed();
    return console.log(list.length ? list.map(m => `${bold(m.id)}\n  ${dim(`${size(m.bytes)} · ${m.quant || ''}`)}`).join('\n') : 'No models here yet. Try: rawfill list');
  }
  if (cmd === 'rm') {
    const m = findInstalled(await installed(), need());
    if (!m) throw new Oops('That model is not on this Mac.');
    if (!await confirm(`Delete ${m.id} (${size(m.bytes)})?`, o.yes)) return;
    await remove(m); return console.log('Deleted.');
  }
  if (cmd === 'pull') { const m = await pull(need(), box, o); return console.log(`Ready. rawfill run ${m.id}`); }
  if (cmd === 'run' || cmd === 'serve') {
    need();
    // A last argument that contains spaces is the question: rawfill run qwen 9b "Tell me something true."
    const ask = cmd === 'run' && rest.length > 1 && /\s/.test(rest.at(-1)) ? rest.pop() : null;
    const name = rest.join(' ');
    const m = (!o.quant && findInstalled(await installed(), name)) || await pull(name, box, o);
    if (process.stdout.isTTY) process.stdout.write(dim('Starting...'));
    let s; try { s = await start(m.file, { context, think: o.think, ...(cmd === 'serve' ? { port } : {}) }); } finally { if (process.stdout.isTTY) process.stdout.write('\r\x1b[K'); }
    const end = () => { s.stop(); process.exit(0); };
    process.once('SIGTERM', end); process.once('SIGHUP', end);
    if (cmd === 'serve') {
      process.once('SIGINT', end);
      console.log(`${bold(m.id)} is running on this Mac only.\n\n  Address  ${s.url}\n  Key      ${s.key}\n\nIt speaks the chat completions format. Ctrl+C stops it.`);
      await new Promise(r => s.child.once('exit', r));
      throw new Oops('The model stopped.');
    }
    const target = { ...s, model: m.id };
    try { if (ask) await reply(target, [{ role: 'user', content: ask }]); else { console.log(bold(m.id)); await converse(target); } } finally { s.stop(); }
    return;
  }
  throw new Oops(`There is no command called ${safe(cmd)}. Try: rawfill --help`);
}

// The same chat against a hosted model on the Book. This one leaves the machine and spends credit.
async function cloud([model, ...words]) {
  const key = (process.env.RAWFILL_API_KEY || '').trim();
  if (!key) throw new Oops(`Make an access key at ${SITE}/keys and set it as RAWFILL_API_KEY.`);
  if (!model?.includes('/')) throw new Oops(`Use a full model id from ${SITE}/book, for example thedrummer/unslopnemo-12b`);
  const target = { url: API, key, model, whole: true, site: SITE };
  console.log(dim(`${safe(model)} is hosted. Messages go to Rawfill and use your credit. Each answer is a fill with a signed receipt.`));
  if (words.length) await reply(target, [{ role: 'user', content: words.join(' ') }]); else await converse(target);
}
