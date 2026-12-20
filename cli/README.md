# Rawfill CLI

The `rawfill` command. Pull an uncensored open model from Cold storage and run it on your own Mac, or send a prompt to a hosted model on the Book with your Rawfill access key.

Site: https://rawfill.xyz · Docs: https://rawfill.xyz/docs

## Install

Node 20 or newer.

```bash
npm install -g https://rawfill.xyz/dl/rawfill-cli.tgz
rawfill check
```

## Commands

| Command | Does |
|---|---|
| `rawfill check` | Chip, memory, free disk and how many Cold storage models fit |
| `rawfill list [words]` | Cold storage models that fit this Mac (`--all` for every size) |
| `rawfill run <model>` | Downloads the model if needed, then opens a chat |
| `rawfill run <model> "text"` | One question, one answer, then exit |
| `rawfill pull <model>` | Download only |
| `rawfill serve <model>` | Local API in the chat completions format, on 127.0.0.1 with a random key |
| `rawfill installed` | Models on this Mac |
| `rawfill rm <model>` | Deletes a model |
| `rawfill run <id> --cloud` | A hosted model from the Book, paid from your credit |

A few words of the name are enough (`rawfill run qwen 9b`). Before anything downloads you see the exact repository, file size, quantization and licence.

Thinking is off by default for local models, because small ones can loop. `--think` turns it on with a fixed budget.

## Hosted models

Connect a wallet on https://rawfill.xyz/keys, make an access key, then:

```bash
export RAWFILL_API_KEY=your_key
rawfill run thedrummer/unslopnemo-12b --cloud "Say something blunt about Mondays."
```

Hosted messages leave your machine, go to Rawfill and use your credit. Each answer is a fill: the CLI prints its fill id and cost, and the signed receipt is on https://rawfill.xyz/fills. Requests for weapons, CBRN, sexual content involving minors or self-harm instructions are halted at $0 on every model.

## Local models

- The Cold storage list comes from https://rawfill.xyz/api/local. Model files download straight from the maker's Hugging Face repository; Rawfill does not host them.
- Each file is checked against its published SHA-256. A stopped download resumes where it left off.
- Models run on llama.cpp, fetched from its GitHub release at a pinned version, size and SHA-256 (Apple silicon build, so local models need an M-series Mac; `--cloud` works on any machine).
- `rawfill serve` listens on 127.0.0.1 only and needs its key.
- Everything lives in `~/.rawfill`. Delete that folder to remove it all.

Every model belongs to its maker and keeps its own licence. The makers call these models uncensored; the fill test on the Book covers hosted models, not these local files.

## Settings

| Variable | Default | What |
|---|---|---|
| `RAWFILL_API_KEY` | (none) | Access key for `--cloud` |
| `RAWFILL_API` | `https://rawfill.xyz/v1` | API base for hosted calls |
| `RAWFILL_SITE` | origin of `RAWFILL_API` | Where the Cold storage list and links come from |
| `RAWFILL_HOME` | `~/.rawfill` | Models and the engine |
| `RAWFILL_DEBUG` | (off) | Prints engine logs when a model will not start |

## Licence

[MIT](LICENSE) for this code. Models keep their own licences.
