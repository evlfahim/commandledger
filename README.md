# CommandLedger

A local-first command ledger that captures terminal history with exit codes, captured output and one-click rerun — explaining why a command failed and ending in action, not just a list of old lines.

![CommandLedger desktop](docs/screenshots/desktop.png)

![CommandLedger mobile](docs/screenshots/mobile.png)

Everything lives in `~/.commandledger` (SQLite database + snippets). No network required.

## Why it's better

| Tool | Exit codes | Captured output | Why-it-failed | Rerun | Snippets |
| --- | --- | --- | --- | --- | --- |
| Shell history | ✗ | ✗ | ✗ | ✗ | ✗ |
| Ghostty-superpowers snippets | ✗ | ✗ | ✗ | ✗ | static text only |
| Muxy snippets | ✗ | ✗ | ✗ | ✗ | no execution feedback |
| Snipdeck | ✗ | ✗ | ✗ | ✗ | copy-only, no run history |
| **CommandLedger** | ✓ | ✓ | ✓ | ✓ | ✓ (with `{{variables}}`) |

## Features

- Auto-capture of commands via shell hook (zsh/bash) into a local SQLite ledger
- Exit code + duration + timestamp per run, with failure highlighting
- Captured stdout/stderr tail (truncated) per run
- One-click rerun of any past command with the same args, showing fresh output
- Plain-language "why" explanation per failed run (heuristic + optional local Ollama)
- Searchable web UI with filters by exit code, duration and directory
- Snippet promotion: turn any ledger entry into a reusable snippet with `{{variables}}`
- JSON import/export of ledger and snippets
- Secret guard before saving snippets (tokens, passwords, URLs)
- Local-first: everything in `~/.commandledger`, no network required

## Install

Requires Node.js 18+ (uses `better-sqlite3`).

```sh
npm install
npm run build        # compiles TypeScript into dist/
npm link             # optional: puts `commandledger` on your PATH
```

Or run without linking: `node dist/cli.js <command>`.

## Run (web UI)

```sh
commandledger serve              # http://127.0.0.1:3737
commandledger serve --port 8080  # custom port
```

The UI offers search, filters (exit code, directory, duration), run detail with a plain-language explanation, one-click rerun, snippet promotion and a snippets tab.

## Capture

Install the shell hook (zsh or bash) to auto-record every command:

```sh
commandledger install-hook       # appends a hook to ~/.zshrc or ~/.bashrc
commandledger uninstall-hook
```

Restart your shell (or `source ~/.zshrc`) after installing.

You can also capture a single command explicitly:

```sh
commandledger capture -- npm test
commandledger record --command "npm test" --exit-code 1 --cwd /path/to/project
```

Each run stores: command, exit code, duration, timestamp, cwd, and a truncated stdout/stderr tail.

## Rerun

```sh
commandledger rerun <id>         # re-executes the command, records a fresh run
commandledger explain <id>       # plain-language why for a failed run
```

In the web UI, click a run and press **Rerun**. The rerun is recorded as a new run linked to the original.

## Snippets

Promote any ledger entry to a reusable snippet with `{{variables}}` (via the UI or the API). A secret guard flags tokens, passwords and URLs before saving. Snippets are stored locally alongside runs.

## Import / export

```sh
commandledger export --out ledger.json   # or print to stdout
commandledger import ledger.json
```

Imports remap run ids and fix `rerunOf` / snippet `runId` references.

## Explanations

Failed runs get a heuristic explanation (exit-code and error-pattern mapping). To use a local Ollama model instead, set `COMMANDLEDGER_EXPLAIN_PROVIDER=ollama` (or pass `provider: 'ollama'` in code); it falls back to the heuristic explainer on any failure.

## Tests

```sh
npm test             # vitest
npm run typecheck    # tsc --noEmit
npm run build        # tsc
```

## VS Code plugin

The `vscode-extension/` directory contains a thin webview wrapper around the core package:

```sh
npm install && npm run build
cd vscode-extension && npm install && npm run compile
```

Then open the repo in VS Code and press `F5` (Extension Development Host), or run `code --extensionDevelopmentPath=vscode-extension .`. In the new window, run **CommandLedger: Open Ledger**. Closing the panel kills the spawned server. See `vscode-extension/README.md` for details.

## Layout

`src/core/` holds the framework-free core (ledger store, capture, rerun, explain, snippets, exporter, server); `src/cli.ts` is the CLI entry; `web/` is the static UI; `vscode-extension/` is the plugin skeleton.
