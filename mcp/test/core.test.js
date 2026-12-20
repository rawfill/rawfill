import test from 'node:test';
import assert from 'node:assert/strict';
import { apiBase, handle } from '../src/core.js';

const MODELS = [
  { id: 'a/raw-1', name: 'Raw One', maker: 'a', label: 'raw', inputs: ['text'], outputs: ['text'], priceIn: 1, priceOut: 1, context: 32000, created: 2, fills24h: 5 },
  { id: 'b/full-1', name: 'Full One', maker: 'b', label: 'full', inputs: ['text'], outputs: ['text'], priceIn: 0, priceOut: 0, free: true, context: 8000, created: 3, fills24h: 9 },
];
const seen = [];
globalThis.fetch = async (url, init = {}) => {
  seen.push({ url, init });
  const u = new URL(url);
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (u.pathname === '/v1/models') return json({ object: 'list', data: MODELS });
  if (u.pathname === '/v1/fills/rf_AAAAAAAAAA') return json({ fill: { id: 'rf_AAAAAAAAAA', at: 1, model: 'a/raw-1', name: 'Raw One', label: 'raw', tokensIn: 3, tokensOut: 4, cost: 0.0001, latencyMs: 900, source: 'mcp', status: 'ok' }, receipt: { id: 'rf_AAAAAAAAAA', signer: '0xabc', message: '{}', signature: '0xsig' } });
  if (u.pathname.startsWith('/v1/fills/')) return json({ error: { message: 'No fill with that id.' } }, 404);
  if (u.pathname === '/v1/chat/completions') return json({ model: 'a/raw-1', choices: [{ message: { content: 'hi' }, finish_reason: 'stop' }], usage: { total_tokens: 7, cost: 0.0001 }, fill_id: 'rf_BBBBBBBBBB', receipt: null });
  return json({ error: { message: 'nope' } }, 404);
};
const ctx = (auth = '') => ({ api: apiBase('https://example.test'), auth });
const call = (name, args, c = ctx()) => handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, c);
const textOf = r => r.result.content.map(c => c.text).join('\n');

test('api base always ends in /v1', () => {
  assert.equal(apiBase('https://x.test/'), 'https://x.test/v1');
  assert.equal(apiBase('https://x.test/v1/'), 'https://x.test/v1');
  assert.equal(apiBase(''), 'https://rawfill.xyz/v1');
});
test('initialize and tools', async () => {
  const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, ctx());
  assert.equal(init.result.serverInfo.name, 'rawfill');
  const tools = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, ctx());
  assert.deepEqual(tools.result.tools.map(t => t.name), ['list_models', 'get_model', 'get_fill', 'chat', 'account']);
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx()), null);
});
test('list_models shows raw only by default and can sort by fills', async () => {
  assert.match(textOf(await call('list_models', {})), /a\/raw-1/);
  assert.doesNotMatch(textOf(await call('list_models', {})), /b\/full-1/);
  const all = textOf(await call('list_models', { raw_only: false, sort: 'fills' }));
  assert.ok(all.indexOf('b/full-1') < all.indexOf('a/raw-1'));
});
test('get_fill checks the id and prints the receipt', async () => {
  assert.equal((await call('get_fill', { id: 'nope' })).result.isError, true);
  assert.match(textOf(await call('get_fill', { id: 'rf_AAAAAAAAAA' })), /Signature: 0xsig/);
  assert.equal((await call('get_fill', { id: 'rf_ZZZZZZZZZZ' })).result.isError, true);
});
test('chat needs a key and reports the fill', async () => {
  assert.equal((await call('chat', { model: 'a/raw-1', prompt: 'hi' })).result.isError, true);
  const r = await call('chat', { model: 'a/raw-1', prompt: 'hi', max_tokens: 8 }, ctx('Bearer rf_test'));
  assert.match(textOf(r), /fill rf_BBBBBBBBBB/);
  const last = seen.at(-1);
  assert.equal(last.init.headers.authorization, 'Bearer rf_test');
  assert.equal(JSON.parse(last.init.body).max_tokens, 8);
});
