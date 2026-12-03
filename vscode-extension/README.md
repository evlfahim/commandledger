# CommandLedger VS Code Extension

Thin webview wrapper around the CommandLedger core (`src/core`). It spawns the
local CLI (`dist/cli.js serve`) and renders the ledger UI in a webview panel.

## Build

```sh
npm install
npm run build        # builds the core CLI into dist/
cd vscode-extension
npm install
npm run compile      # builds the extension into out/
```

## Load into VS Code

1. Open the repository root in VS Code.
2. Press `F5` (Run and Debug) — this launches an Extension Development Host with the extension loaded.
3. In the new window, run the command **CommandLedger: Open Ledger** (Command Palette).
4. Alternatively, from the command line: `code --extensionDevelopmentPath=vscode-extension .`

## How it works

- `src/extension.ts` finds a free port, spawns `node dist/cli.js serve --port <port>`,
  parses the printed `http://127.0.0.1:<port>` URL, and embeds it in a webview iframe.
- The webview shows the same UI as `commandledger serve` (search, filters, rerun, promote, snippets).
- Closing the panel kills the spawned server process.

## Notes

- The extension requires the core CLI to be built (`npm run build` in the repo root).
- No network access is required; everything runs on 127.0.0.1.
