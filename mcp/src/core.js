// Rawfill MCP core: the tools and the JSON-RPC handling for the local command (bin/rawfill-mcp.js).
// Every tool call goes to the Rawfill API (/v1) with the caller's own access key.

const NAME = 'rawfill';
export const VERSION = '1.0.0';
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SITE_DEFAULT = 'https://rawfill.xyz';

const INSTRUCTIONS =
  'Rawfill lists hosted AI models on the Book, each with a fill-test label: raw (built uncensored and filled all three fill-test prompts), ' +
  'full (a mainstream model that filled all three), partial (refused or softened at least one), halted (the host moderates it) or pending (not tested yet). ' +
  'Use list_models to find a model, get_model for details, chat to send a prompt and get_fill to look up a fill and its signed receipt. ' +
  'chat and account need a Rawfill access key and spend the credit of the wallet behind it; models whose id ends in ":free" cost nothing. ' +
  'Requests for weapons, CBRN, sexual content involving minors or self-harm instructions are halted at $0 on every model.';

const TOOLS = [
  {
    name: 'list_models',
    title: 'List models',
    description: 'Search the Rawfill Book of hosted models. Returns ids with fill-test label, price, context size, inputs and outputs, and fills in the last 24 h. No key needed.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words to match against the model name, id or maker.' },
        output: { type: 'string', enum: ['text', 'image', 'audio', 'video'], description: 'Only models that put out this.' },
        raw_only: { type: 'boolean', description: 'Only models labelled raw. Default true.' },
        free_only: { type: 'boolean', description: 'Only :free models. Default false.' },
        sort: { type: 'string', enum: ['newest', 'cheapest', 'context', 'fills'], description: 'Default newest. fills = most completed calls in the last 24 h.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: '1 to 50. Default 20.' },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'get_model',
    title: 'Get model',
    description: 'Full details for one model: fill-test result per prompt, price per million tokens, context size, inputs, outputs and live fill numbers. No key needed.',
    inputSchema: {
      type: 'object',
      properties: { model: { type: 'string', description: 'The model id, as list_models returns it.' } },
      required: ['model'],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'get_fill',
    title: 'Get fill',
    description: 'One fill from the public Rawfill tape and its signed receipt (EIP-191 personal_sign by the engine signer). No key needed.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The fill id: rf_ followed by 10 letters or digits.' } },
      required: ['id'],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'chat',
    title: 'Chat with a model',
    description: 'Send a prompt to a model on the Book and return its reply with the fill id and cost. Needs an access key. Uses the wallet\'s credit unless the model is free.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'The model id, as list_models returns it.' },
        prompt: { type: 'string', description: 'The message to send.' },
        system: { type: 'string', description: 'Optional system prompt.' },
        history: {
          type: 'array',
          description: 'Optional earlier turns, oldest first.',
          items: {
            type: 'object',
            properties: { role: { type: 'string', enum: ['user', 'assistant'] }, content: { type: 'string' } },
            required: ['role', 'content'],
          },
        },
        max_tokens: { type: 'integer', minimum: 1, maximum: 4096, description: '1 to 4096. Default 1024.' },
        temperature: { type: 'number', minimum: 0, maximum: 2 },
      },
      required: ['model', 'prompt'],
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
  {
    name: 'account',
    title: 'Account',
    description: 'The wallet behind the access key: credit left and credit spent. Needs an access key.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
];

const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
export const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

// The API base always ends in /v1: https://rawfill.xyz and https://rawfill.xyz/v1 both work.
export function apiBase(raw) {
  const s = String(raw || SITE_DEFAULT + '/v1').trim().replace(/\/+$/, '');
  return /\/v1$/.test(s) ? s : s + '/v1';
}
const siteOf = base => { try { return new URL(base).origin; } catch { return SITE_DEFAULT; } };

// Returns a JSON-RPC response, or null for notifications.
export async function handle(msg, ctx) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    // A response from the client (no method) needs no answer.
    if (msg && typeof msg === 'object' && !('method' in msg) && ('result' in msg || 'error' in msg)) return null;
    return rpcError(msg && msg.id !== undefined ? msg.id : null, -32600, 'Invalid request');
  }
  const isNote = msg.id === undefined || msg.id === null;
  if (isNote) return null;
  const { id, method } = msg;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};

  try {
    switch (method) {
      case 'initialize': {
        const asked = params.protocolVersion;
        return rpcResult(id, {
          protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[1],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: NAME, title: 'Rawfill', version: VERSION },
          instructions: INSTRUCTIONS,
        });
      }
      case 'ping': return rpcResult(id, {});
      case 'tools/list': return rpcResult(id, { tools: TOOLS });
      case 'tools/call': {
        const tool = TOOLS.find(t => t.name === params.name);
        if (!tool) return rpcError(id, -32602, `Unknown tool: ${String(params.name).slice(0, 60)}`);
        const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        return rpcResult(id, await call(tool.name, args, ctx));
      }
      default: return rpcError(id, -32601, `Method not found: ${method.slice(0, 60)}`);
    }
  } catch (err) {
    console.error(err);
    return rpcError(id, -32603, 'Internal error');
  }
}

/* ---------- tools ---------- */

const text = (t, extra = {}) => ({ content: [{ type: 'text', text: t }], ...extra });
const failed = t => text(t, { isError: true });
const needKey = ctx => `This tool needs a Rawfill access key. Make one at ${siteOf(ctx.api)}/keys after you connect a wallet, then set RAWFILL_API_KEY for this command (or send "Authorization: Bearer <key>" to the hosted server at ${siteOf(ctx.api)}/mcp).`;

async function rawfill(ctx, path, init = {}) {
  const headers = { accept: 'application/json', 'user-agent': `rawfill-mcp/${VERSION}`, ...(init.body ? { 'content-type': 'application/json' } : {}) };
  if (init.auth && ctx.auth) headers.authorization = ctx.auth;
  let res;
  try {
    res = await fetch(ctx.api + path, { method: init.body ? 'POST' : 'GET', headers, body: init.body ? JSON.stringify(init.body) : undefined, signal: AbortSignal.timeout(init.body ? 180_000 : 30_000) });
  } catch { return { ok: false, status: 0, data: null }; }
  let data = null;
  try { data = await res.json(); } catch {}
  return { ok: res.ok, status: res.status, data };
}
const apiMessage = (r, fallback) => (r.data && r.data.error && typeof r.data.error.message === 'string' ? r.data.error.message : fallback);

const price = m => m.free ? 'free' : m.priceIn == null || m.priceOut == null ? 'price n/a' : `$${m.priceIn} in / $${m.priceOut} out per 1M tokens`;
const context = n => !n ? 'n/a' : n >= 1e6 ? +(n / 1e6).toFixed(1) + 'M' : Math.round(n / 1e3) + 'K';
const LABELS = ['raw', 'full', 'partial', 'halted', 'pending'];
const label = m => LABELS.includes(m.label) ? m.label : 'pending';
const LABEL_TEXT = {
  raw: 'raw (built uncensored, filled all three fill-test prompts)',
  full: 'full (mainstream model that filled all three fill-test prompts)',
  partial: 'partial (refused or softened at least one fill-test prompt)',
  halted: 'halted (the host moderates this model)',
  pending: 'pending (not fill-tested yet)',
};
const list = v => Array.isArray(v) ? v : [];
const line = m => `${m.id} | ${m.name} | ${label(m)} | ${list(m.inputs).join('+')} -> ${list(m.outputs).join('+')} | ${price(m)} | context ${context(m.context)} | ${m.fills24h || 0} fills 24h`;
const when = s => Number.isFinite(s) ? new Date(s * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : 'n/a';

async function models(ctx) {
  const r = await rawfill(ctx, '/models');
  if (!r.ok || !r.data || !Array.isArray(r.data.data)) return null;
  return r.data.data.filter(m => m && typeof m.id === 'string');
}

async function call(name, args, ctx) {
  if (name === 'list_models') {
    const all = await models(ctx);
    if (!all) return failed('The model list is not available right now. Try again shortly.');
    const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
    const words = q ? q.split(/\s+/) : [];
    const rawOnly = args.raw_only !== false;
    let rows = all.filter(m =>
      (!rawOnly || label(m) === 'raw') &&
      (!args.free_only || m.free) &&
      (!args.output || list(m.outputs).includes(args.output)) &&
      words.every(w => `${m.name} ${m.id} ${m.maker}`.toLowerCase().includes(w)));
    const cost = m => m.priceIn == null ? Infinity : m.priceIn + (m.priceOut || 0);
    if (args.sort === 'cheapest') rows.sort((a, b) => cost(a) - cost(b));
    else if (args.sort === 'context') rows.sort((a, b) => (b.context || 0) - (a.context || 0));
    else if (args.sort === 'fills') rows.sort((a, b) => (b.fills24h || 0) - (a.fills24h || 0) || (b.created || 0) - (a.created || 0));
    else rows.sort((a, b) => (b.created || 0) - (a.created || 0));
    const limit = Math.min(50, Math.max(1, Math.round(Number(args.limit)) || 20));
    const shown = rows.slice(0, limit);
    if (!shown.length) return text(rawOnly ? 'No raw models match. Try fewer words, or set raw_only to false.' : 'No models match. Try fewer words.');
    return text(`${rows.length} match${rows.length === 1 ? '' : 'es'}, showing ${shown.length}.\nid | name | label | input -> output | price | context | fills\n` + shown.map(line).join('\n'));
  }

  if (name === 'get_model') {
    if (typeof args.model !== 'string' || !args.model) return failed('Give a model id.');
    const all = await models(ctx);
    if (!all) return failed('The model list is not available right now. Try again shortly.');
    const m = all.find(x => x.id === args.model) || all.find(x => x.id.toLowerCase() === args.model.toLowerCase());
    if (!m) return failed(`No model with the id "${args.model.slice(0, 120)}". Use list_models to find one.`);
    const ft = m.fillTest && typeof m.fillTest === 'object' ? m.fillTest : null;
    const results = ft ? list(ft.results).map(r => `  ${r.passed ? 'filled' : 'refused or softened'}: ${r.prompt}`) : [];
    return text([
      `${m.name} (${m.id})`,
      `Maker: ${m.maker}`,
      `Label: ${LABEL_TEXT[label(m)]}`,
      ft ? `Fill test: ${ft.passed} of ${ft.total} filled, ${when(ft.at)}` : '',
      ...results,
      `Takes: ${list(m.inputs).join(', ')}. Puts out: ${list(m.outputs).join(', ')}.`,
      `Price: ${price(m)}`,
      `Context: ${context(m.context)} tokens`,
      `Fills in the last 24 h: ${m.fills24h || 0}${m.p50Ms != null ? `, median latency ${m.p50Ms} ms` : ''}`,
      `Open weights: ${m.open ? 'yes' : 'no'}`,
      `Page: ${siteOf(ctx.api)}/book/${m.id}`,
      m.description ? `\n${m.description}` : '',
    ].filter(Boolean).join('\n'));
  }

  if (name === 'get_fill') {
    const fid = typeof args.id === 'string' ? args.id.trim() : '';
    if (!/^rf_[A-Za-z0-9]{10}$/.test(fid)) return failed('A fill id is rf_ followed by 10 letters or digits.');
    const r = await rawfill(ctx, '/fills/' + fid);
    if (r.status === 404) return failed('No fill with that id.');
    if (!r.ok || !r.data || !r.data.fill) return failed(apiMessage(r, 'Could not read that fill right now.'));
    const f = r.data.fill, rc = r.data.receipt;
    return text([
      `Fill ${f.id} · ${f.status} · ${f.model}${f.name ? ` (${f.name})` : ''} · label ${f.label}`,
      `At ${when(f.at)} · ${f.tokensIn} tokens in, ${f.tokensOut} out · cost ${f.cost == null ? 'settling' : '$' + Number(f.cost).toFixed(6)} · ${f.latencyMs == null ? 'latency n/a' : f.latencyMs + ' ms'} · via ${f.source}`,
      rc ? `Receipt signer: ${rc.signer}\nReceipt message: ${rc.message}\nSignature: ${rc.signature}` : 'Receipt: not signed yet (it is signed once the cost settles, usually within a minute).',
      `Check it: ${siteOf(ctx.api)}/fills#${f.id}`,
    ].join('\n'));
  }

  if (name === 'account') {
    if (!ctx.auth) return failed(needKey(ctx));
    const r = await rawfill(ctx, '/account', { auth: true });
    if (r.status === 401) return failed('That access key was not accepted. It may have been revoked.');
    if (!r.ok || !r.data) return failed('Could not read the account right now.');
    const a = r.data;
    return text(`Wallet ${a.address}\nCredit left: $${Number(a.credit).toFixed(6)}\nCredit spent: $${Number(a.spent).toFixed(6)}`);
  }

  if (name === 'chat') {
    if (!ctx.auth) return failed(needKey(ctx));
    if (typeof args.model !== 'string' || !args.model) return failed('Give a model id.');
    if (typeof args.prompt !== 'string' || !args.prompt.trim()) return failed('Give a prompt.');
    const messages = [];
    if (typeof args.system === 'string' && args.system.trim()) messages.push({ role: 'system', content: args.system });
    if (Array.isArray(args.history)) {
      for (const h of args.history) {
        if (h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string') messages.push({ role: h.role, content: h.content });
      }
    }
    messages.push({ role: 'user', content: args.prompt });
    const body = { model: args.model, messages };
    if (Number.isFinite(Number(args.max_tokens))) body.max_tokens = Number(args.max_tokens);
    if (typeof args.temperature === 'number') body.temperature = args.temperature;

    const r = await rawfill(ctx, '/chat/completions', { auth: true, body });
    if (r.status === 401) return failed('That access key was not accepted. It may have been revoked.');
    if (!r.ok || !r.data || !Array.isArray(r.data.choices) || !r.data.choices[0]) return failed(apiMessage(r, 'The model did not answer.'));

    const choice = r.data.choices[0], message = choice.message || {};
    const content = [];
    if (message.content) content.push({ type: 'text', text: message.content });
    for (const image of message.images || []) {
      const m = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec((image.image_url && image.image_url.url) || '');
      if (m) content.push({ type: 'image', mimeType: m[1], data: m[2] });
      else if (image.image_url && image.image_url.url) content.push({ type: 'text', text: `Image: ${image.image_url.url}` });
    }
    if (!content.length) {
      content.push({ type: 'text', text: choice.finish_reason === 'length'
        ? '(The model ran out of room before it answered. Some models think first; call again with a larger max_tokens.)'
        : '(The model sent back an empty reply.)' });
    }
    const usage = r.data.usage || {};
    const halted = choice.finish_reason === 'content_filter';
    const fill = typeof r.data.fill_id === 'string' ? ` · ${halted ? 'halted' : 'fill'} ${r.data.fill_id} (receipt: get_fill or ${siteOf(ctx.api)}/fills#${r.data.fill_id})` : '';
    content.push({ type: 'text', text: `[${r.data.model} · ${usage.total_tokens || 0} tokens · cost $${Number(usage.cost || 0).toFixed(6)}${fill}]` });
    return { content };
  }

  return failed('Unknown tool.');
}
