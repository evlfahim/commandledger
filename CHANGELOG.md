# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-03

First public skeleton. Local-first command ledger with a CLI, a local web UI and a VS Code plugin path.

### Added

- SQLite-backed ledger store (`runs`, `snippets`) in `~/.commandledger`
- Shell hook installer for zsh/bash (`install-hook` / `uninstall-hook`, with `--shell`)
- Capture runner: executes a command and records exit code, duration, timestamp, cwd and a truncated stdout/stderr tail
- Rerun command: re-executes a past command and records a fresh linked run
- Plain-language "why" explanations for failed runs (heuristic exit-code/error-pattern mapping)
- Optional Ollama explanation provider behind `COMMANDLEDGER_EXPLAIN_PROVIDER=ollama`
- Searchable web UI: filters by exit code, duration and directory, run detail, one-click rerun, snippet promotion, snippets tab
- Snippet promotion with `{{variables}}` and a secret guard (tokens, passwords, URLs)
- JSON import/export of ledger and snippets (with id remapping)
- VS Code plugin skeleton (webview panel wrapping the core package)
- CLI: `serve`, `capture`, `record`, `rerun`, `explain`, `export`, `import`, `install-hook`, `uninstall-hook`, `--help`
