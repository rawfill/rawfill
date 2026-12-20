#!/usr/bin/env node
// Rawfill MCP server, local. Speaks the Model Context Protocol over stdio:
// one JSON-RPC message per line on stdin, answers on stdout, logs on stderr.
import { createInterface } from 'node:readline';
import { apiBase, handle, rpcError, VERSION } from '../src/core.js';

const arg = process.argv[2];
if (arg === '--version' || arg === '-v') { console.log(VERSION); process.exit(0); }
if (arg === '--help' || arg === '-h') {
  console.log(`rawfill-mcp ${VERSION}
MCP server for Rawfill: search the Book of hosted models, chat with them and look up fills with signed receipts.

An MCP client starts it over stdio. Settings come from the environment:
  RAWFILL_API_KEY   Access key from https://rawfill.xyz/keys (needed for chat and account)
  RAWFILL_API       API base (default https://rawfill.xyz/v1)`);
  process.exit(0);
}

// A client with no key saved may pass its placeholder through as text: treat that as no key.
const raw = (process.env.RAWFILL_API_KEY || '').trim();
const key = raw.startsWith('${') ? '' : raw;
const ctx = { api: apiBase(process.env.RAWFILL_API), auth: key ? `Bearer ${key}` : '' };

const send = msg => process.stdout.write(JSON.stringify(msg) + '\n');
let pending = 0, closed = false;
const done = () => { if (closed && pending === 0) process.exit(0); };

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', async line => {
  line = line.trim();
  if (!line) return;
  let msg;
  try { msg = JSON.parse(line); } catch { send(rpcError(null, -32700, 'Parse error')); return; }
  pending++;
  try {
    const list = Array.isArray(msg) ? msg : [msg];
    const out = (await Promise.all(list.map(m => handle(m, ctx)))).filter(Boolean);
    if (out.length) send(Array.isArray(msg) ? out : out[0]);
  } catch (err) {
    console.error(err);
  } finally {
    pending--;
    done();
  }
});
lines.on('close', () => { closed = true; done(); });
