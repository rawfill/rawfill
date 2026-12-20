import readline from 'node:readline';
import { dim, lime, Oops, safe } from './ui.js';

const FILL_ID = /^rf_[A-Za-z0-9]{10}$/;

// Sends a thread and prints the reply as it comes in. Returns the full text.
// Hosted calls (target.whole) come back in one piece with a fill id and a signed receipt.
export async function reply(target, messages, signal) {
  let res;
  try {
    res = await fetch(target.url + '/chat/completions', {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${target.key}` },
      body: JSON.stringify({ model: target.model, messages, stream: !target.whole }),
    });
  } catch (err) { if (signal?.aborted) return ''; throw new Oops('The model stopped answering.'); }
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    throw new Oops(safe(j?.error?.message || `The model answered with an error (${res.status}).`));
  }
  if (target.whole) {
    const j = await res.json().catch(() => null);
    if (!j) throw new Oops('The answer could not be read.');
    const c = j.choices?.[0] || {};
    const text = c.message?.content || '';
    process.stdout.write(safe(text) + '\n');
    const cost = Number(j.usage?.cost || 0);
    const halted = c.finish_reason === 'content_filter';
    if (typeof j.fill_id === 'string' && FILL_ID.test(j.fill_id)) {
      console.log(dim(`${halted ? 'halted' : 'fill'} ${j.fill_id} · $${cost.toFixed(6)} · receipt ${target.site}/fills#${j.fill_id}`));
    }
    return halted ? '' : text;
  }
  let text = '', buf = '', thinking = false, ended = '';
  const dec = new TextDecoder(), tty = process.stdout.isTTY;
  const unthink = () => { if (thinking) { process.stdout.write('\r\x1b[K'); thinking = false; } };
  try {
    for await (const c of res.body) {
      buf += dec.decode(c, { stream: true });
      for (let n; (n = buf.indexOf('\n')) >= 0;) {
        const line = buf.slice(0, n).trim(); buf = buf.slice(n + 1);
        if (!line.startsWith('data:') || line.endsWith('[DONE]')) continue;
        let j; try { j = JSON.parse(line.slice(5)); } catch { continue; }
        if (j.error) throw new Oops(safe(j.error.message || 'The model stopped with an error.'));
        const d = j.choices?.[0]?.delta || {};
        ended = j.choices?.[0]?.finish_reason || ended;
        if (!text && d.content) d.content = d.content.trimStart();
        if (d.reasoning_content && !text && !thinking && tty) { process.stdout.write(dim('Thinking...')); thinking = true; }
        if (d.content) { unthink(); text += d.content; process.stdout.write(safe(d.content)); }
      }
    }
  } catch (err) { unthink(); if (!signal?.aborted) throw err.friendly ? err : new Oops('The model stopped partway.'); }
  unthink();
  process.stdout.write('\n');
  if (signal?.aborted) return text;
  if (ended === 'length') console.log(dim('Out of context. Start over with /clear, or run again with a bigger --context.'));
  else if (!text) console.log(dim('No answer came back. Try again or put it another way.'));
  return text;
}

export function converse(target) {
  console.log(dim('Type a message. /clear starts over, /bye quits, Ctrl+C stops a reply.\n'));
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: lime('> ') });
  let thread = [], busy = null;
  return new Promise(resolve => {
    rl.on('SIGINT', () => { if (busy) busy.abort(); else rl.close(); });
    rl.on('close', () => { busy?.abort(); resolve(); });
    rl.on('line', async line => {
      const text = line.trim();
      if (busy) return;
      if (text === '/bye' || text === '/exit') return rl.close();
      if (text === '/clear') { thread = []; console.log(dim('Started over.')); return rl.prompt(); }
      if (!text) return rl.prompt();
      busy = new AbortController();
      thread.push({ role: 'user', content: text });
      try {
        const answer = await reply(target, thread, busy.signal);
        if (answer) thread.push({ role: 'assistant', content: answer }); else thread.pop();
      } catch (err) { thread.pop(); console.log(err.friendly ? err.message : 'Something went wrong.'); }
      busy = null;
      console.log(); rl.prompt();
    });
    rl.prompt();
  });
}
