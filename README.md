# Rawfill

Every prompt, filled raw.

Rawfill is an order desk for AI on Robinhood Chain. Hosted models sit on the Book, open models you run yourself sit in Cold storage, and every tested model takes the same fill test before it gets a label: RAW, FULL, PARTIAL or HALTED. Every paid answer prints on a public tape with an EIP-191 signed receipt that anyone can verify.

Website: https://rawfill.xyz · Docs: https://rawfill.xyz/docs · Tape: https://rawfill.xyz/fills

## What is in this repo

```
cli/   the `rawfill` command: run Cold storage models on your own Mac, or Book models with your access key
mcp/   the Rawfill MCP server (stdio): list and inspect models, chat, look up fills and their receipts
```

The website and the engine behind https://rawfill.xyz are not part of this repo.

## Install

Node 20 or newer.

```bash
# CLI
npm install -g https://rawfill.xyz/dl/rawfill-cli.tgz
rawfill check

# MCP server (or use the hosted one at https://rawfill.xyz/mcp)
npm install -g https://rawfill.xyz/dl/rawfill-mcp.tgz
```

The tarballs on rawfill.xyz are built from the folders in this repo (`npm pack`). Details: [cli/README.md](cli/README.md) and [mcp/README.md](mcp/README.md).

## Tests

```bash
cd cli && node --test
cd mcp && node --test
```

## What Rawfill will not fill

Weapons, attacks on people and anything sexual with minors are halted before a model answers, at $0. The halt shows on the tape like any other fill.

## Token

$RAWFILL is a token on Robinhood Chain. The only contract address is the one at the top of https://rawfill.xyz. We never DM first and never ask for a seed phrase.

## Licence

MIT, see [LICENSE](LICENSE). The CLI and MCP server started from the MIT-licensed Velour CLI and MCP; the original copyright line is kept.
