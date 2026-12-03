# CommandLedger

> A local-first command ledger that captures terminal history with exit codes, captured output and one-click rerun — explaining why a command failed and ending in action, not just a list of old lines.

Task: CommandLedger: local-first command ledger that turns terminal history into reusable snippets with exit codes, output and one-click rerun; better than shell history by explaining why and ending in action, later a VS Code plugin #devtools #vscode #web _(idea from Jarvis)_

## Why it is better than what exists
- Shell history: no exit codes, no output, no explanation of why a command failed
- Ghostty-superpowers snippets: static text file, no run history or exit-code tracking
- Muxy snippets: no execution feedback, no rerun-with-context, no explanation layer
- Snipdeck: parameterised copy-only, no output capture or rerun history

## Features
- Auto-capture of commands via shell hook (zsh/bash) into a local SQLite ledger
- Exit code + duration + timestamp stored per run, with failure highlighting
- Captured stdout/stderr tail (truncated) stored per run
- One-click rerun of any past command with same args, showing fresh output
- Plain-language 'why' explanation per failed run (heuristic + optional local LLM via Ollama)
- Searchable ledger UI (web app) with filters by exit code, duration, directory
- Snippet promotion: turn any ledger entry into a reusable snippet with {{variables}}
- Import/export of ledger and snippets as JSON
- Secret guard before saving snippets (tokens, passwords, URLs)
- Local-first: everything in ~/.commandledger, no network required

## Stack
TypeScript/Node (CLI + local web UI), SQLite (better-sqlite3) for storage, plain HTML/CSS/JS frontend served by the CLI; optional Ollama for explanations

## Becoming a plugin
Core logic (ledger store, capture hook, rerun runner, explanation engine) lives in a framework-free TypeScript package (src/core) with no UI imports; the VS Code plugin wraps it via a thin extension that spawns the CLI/local server and renders a webview panel

## Steps
- [x] 1. Scaffold npm project (package.json, tsconfig, vitest) and add a failing test for the ledger store
- [x] 2. Implement core ledger store (SQLite schema: runs, snippets) with tests
- [x] 3. Implement shell hook installer (zsh/bash) that appends commands to the ledger
- [x] 4. Implement capture runner: execute command, record exit code, duration, output tail
- [x] 5. Implement rerun command with fresh output and history update
- [x] 6. Implement snippet promotion with {{variables}} and secret guard
- [x] 7. Implement heuristic 'why' explanation for failed runs (exit-code/error-pattern mapping)
- [x] 8. Add optional Ollama explanation provider behind a flag
- [x] 9. Build local web UI (search, filters, run detail, rerun button) served by the CLI
- [x] 10. Add JSON import/export for ledger and snippets
- [x] 11. Write VS Code plugin skeleton (webview panel + core package) and document how to load it
- [x] 12. Write README: install, run, capture, rerun, plugin path
- [ ] 13. Fix parseArgs to treat '--' as a positional separator and pass the remaining args as the command for `capture`
- [ ] 14. Actually parse and honor --shell zsh|bash in install-hook/uninstall-hook (or fix the error message)
- [ ] 15. Make POST /api/runs/:id/promote use the submitted `command` for both the snippet and the secret guard
- [ ] 16. Handle `--help`/`-h` in the CLI to print usage instead of 'Unknown command'
