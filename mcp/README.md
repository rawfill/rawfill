# Rawfill MCP

Give an agent the Rawfill Book: search hosted AI models by fill-test label, chat with them on your own credit and look up any fill with its signed receipt, over the Model Context Protocol.

Site: https://rawfill.xyz · Docs: https://rawfill.xyz/docs

## Tools

| Tool | Does | Key |
|---|---|---|
| `list_models` | Search the Book by name, output, price, context or fills (raw models only by default) | No |
| `get_model` | One model: label, fill-test result per prompt, price, context, fills in the last 24 h | No |
| `get_fill` | One fill from the public tape with its EIP-191 receipt | No |
| `chat` | Send a prompt, get the reply plus fill id and cost | Yes |
| `account` | Credit left and spent for the wallet behind the key | Yes |

Make an access key at https://rawfill.xyz/keys after you connect a wallet.

## Hosted server

Rawfill also runs the same tools at `https://rawfill.xyz/mcp` (Streamable HTTP, no state).

```bash
claude mcp add --transport http rawfill https://rawfill.xyz/mcp --header "Authorization: Bearer YOUR_KEY"
```

```json
{
  "mcpServers": {
    "rawfill": {
      "type": "http",
      "url": "https://rawfill.xyz/mcp",
      "headers": { "Authorization": "Bearer YOUR_KEY" }
    }
  }
}
```

## Local server (stdio)

For clients that only start local commands. Node 18 or newer, no dependencies.

```bash
npm install -g https://rawfill.xyz/dl/rawfill-mcp.tgz
claude mcp add rawfill --env RAWFILL_API_KEY=YOUR_KEY -- rawfill-mcp
```

```json
{
  "mcpServers": {
    "rawfill": {
      "command": "rawfill-mcp",
      "env": { "RAWFILL_API_KEY": "YOUR_KEY" }
    }
  }
}
```

| Variable | What |
|---|---|
| `RAWFILL_API_KEY` | Access key. Needed for `chat` and `account`. |
| `RAWFILL_API` | API base. Default `https://rawfill.xyz/v1`. |

## How it works

Each tool call goes to the Rawfill API with your key, so usage comes off your own wallet's credit. Models whose id ends in `:free` cost nothing. Requests for weapons, CBRN, sexual content involving minors or self-harm instructions are halted at $0 on every model, and the halt shows on the fills tape like any other call.

| Path | Contents |
|---|---|
| `src/core.js` | Tools and JSON-RPC handling |
| `bin/rawfill-mcp.js` | The stdio command |

## Licence

[MIT](LICENSE)
