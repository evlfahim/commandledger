import * as vscode from 'vscode';
import { spawn, ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';

let serverProc: ChildProcess | undefined;

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function cliPath(context: vscode.ExtensionContext): string {
  // The extension lives in <repo>/vscode-extension; the CLI is <repo>/dist/cli.js
  const root = join(context.extensionPath, '..');
  return join(root, 'dist', 'cli.js');
}

async function openPanel(context: vscode.ExtensionContext): Promise<void> {
  const cli = cliPath(context);
  if (!existsSync(cli)) {
    vscode.window.showErrorMessage('CommandLedger: CLI not built. Run `npm run build` in the repository root first.');
    return;
  }
  const port = await findFreePort();
  const proc = spawn(process.execPath, [cli, 'serve', '--port', String(port)], {
    env: { ...process.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc = proc;

  const url = await new Promise<string | null>((resolve) => {
    let buf = '';
    const timer = setTimeout(() => resolve(null), 10000);
    proc.stdout?.on('data', (d) => {
      buf += d.toString();
      const m = buf.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (m) { clearTimeout(timer); resolve(`http://127.0.0.1:${m[1]}`); }
    });
    proc.on('exit', () => { clearTimeout(timer); resolve(null); });
  });

  if (!url) {
    vscode.window.showErrorMessage('CommandLedger: failed to start local server.');
    return;
  }

  const panel = vscode.window.createWebviewPanel('commandledger', 'CommandLedger', vscode.ViewColumn.One, {
    enableScripts: true,
    retainContextWhenHidden: true,
  });
  panel.webview.html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="${url}"></iframe></body></html>`;
  panel.onDidDispose(() => {
    if (serverProc) { serverProc.kill(); serverProc = undefined; }
  });
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('commandledger.open', () => openPanel(context))
  );
}

export function deactivate(): void {
  if (serverProc) { serverProc.kill(); serverProc = undefined; }
}
