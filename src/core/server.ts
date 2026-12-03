import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { LedgerStore } from './ledger.js';
import { rerunRun } from './rerun.js';
import { explainRun } from './explain.js';
import { promoteRun, SecretGuardError } from './snippets.js';

export interface ServerOptions {
  store: LedgerStore;
  webDir: string;
  port?: number;
  host?: string;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(data);
}

function parseQuery(url: string): URLSearchParams {
  const q = url.indexOf('?');
  return new URLSearchParams(q >= 0 ? url.slice(q + 1) : '');
}

async function readBody(req: IncomingMessage): Promise<string> {
  let data = '';
  for await (const chunk of req) data += chunk;
  return data;
}

export function createApp(opts: ServerOptions) {
  const { store, webDir } = opts;

  async function handleApi(req: IncomingMessage, res: ServerResponse, path: string, query: URLSearchParams): Promise<boolean> {
    const url = new URL(path, 'http://localhost');
    const p = url.pathname;

    if (req.method === 'GET' && p === '/api/runs') {
      const filter: Record<string, unknown> = {};
      const search = query.get('search');
      if (search) filter.search = search;
      const exitCode = query.get('exitCode');
      if (exitCode !== null && exitCode !== '') filter.exitCode = Number(exitCode);
      const minDur = query.get('minDurationMs');
      if (minDur) filter.minDurationMs = Number(minDur);
      const maxDur = query.get('maxDurationMs');
      if (maxDur) filter.maxDurationMs = Number(maxDur);
      const cwd = query.get('cwd');
      if (cwd) filter.cwd = cwd;
      const limit = query.get('limit');
      const offset = query.get('offset');
      if (limit) filter.limit = Math.min(Number(limit) || 100, 500);
      if (offset) filter.offset = Number(offset) || 0;
      const runs = store.listRuns(filter as never);
      const total = store.countRuns(filter as never);
      sendJson(res, 200, { runs, total });
      return true;
    }

    if (req.method === 'GET' && p === '/api/runs/cwds') {
      const rows = store.db.prepare('SELECT DISTINCT cwd FROM runs ORDER BY cwd').all() as { cwd: string }[];
      sendJson(res, 200, { cwds: rows.map((r) => r.cwd) });
      return true;
    }

    const runMatch = p.match(/^\/api\/runs\/(\d+)$/);
    if (req.method === 'GET' && runMatch) {
      const run = store.getRun(Number(runMatch[1]));
      if (!run) { sendJson(res, 404, { error: 'not found' }); return true; }
      sendJson(res, 200, { run, explanation: explainRun(run) });
      return true;
    }

    const rerunMatch = p.match(/^\/api\/runs\/(\d+)\/rerun$/);
    if (req.method === 'POST' && rerunMatch) {
      try {
        const result = await rerunRun(store, Number(rerunMatch[1]));
        sendJson(res, 200, { id: result.id, run: result.run, result: result.result });
      } catch (err) {
        sendJson(res, 404, { error: err instanceof Error ? err.message : String(err) });
      }
      return true;
    }

    const explainMatch = p.match(/^\/api\/runs\/(\d+)\/explain$/);
    if (req.method === 'POST' && explainMatch) {
      const run = store.getRun(Number(explainMatch[1]));
      if (!run) { sendJson(res, 404, { error: 'not found' }); return true; }
      sendJson(res, 200, { explanation: explainRun(run) });
      return true;
    }

    const promoteMatch = p.match(/^\/api\/runs\/(\d+)\/promote$/);
    if (req.method === 'POST' && promoteMatch) {
      try {
        const body = JSON.parse((await readBody(req)) || '{}');
        const result = promoteRun(store, Number(promoteMatch[1]), {
          command: typeof body.command === 'string' ? body.command : undefined,
          title: body.title,
          description: body.description,
          variables: body.variables,
          allowSecrets: body.allowSecrets === true,
        });
        sendJson(res, 200, { snippet: result.snippet, command: result.command, secrets: result.secrets });
      } catch (err) {
        if (err instanceof SecretGuardError) {
          sendJson(res, 409, { error: err.message, secrets: err.secrets });
        } else {
          sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
        }
      }
      return true;
    }

    if (req.method === 'GET' && p === '/api/snippets') {
      sendJson(res, 200, { snippets: store.listSnippets() });
      return true;
    }

    const snippetMatch = p.match(/^\/api\/snippets\/(\d+)$/);
    if (req.method === 'DELETE' && snippetMatch) {
      const ok = store.deleteSnippet(Number(snippetMatch[1]));
      sendJson(res, ok ? 200 : 404, { deleted: ok });
      return true;
    }

    return false;
  }

  async function handleStatic(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    let rel = path === '/' ? '/index.html' : path;
    const safe = normalize(rel).replace(/^(\.\.[/\\])+/, '');
    const filePath = join(webDir, safe);
    if (!filePath.startsWith(webDir)) { res.writeHead(403); res.end('Forbidden'); return; }
    try {
      const data = await readFile(filePath);
      const type = MIME[extname(filePath)] ?? 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
      res.end(data);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
    }
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        const handled = await handleApi(req, res, url.pathname + (url.search || ''), url.searchParams);
        if (handled) return;
        sendJson(res, 404, { error: 'not found' });
        return;
      }
      await handleStatic(req, res, url.pathname);
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  return server;
}

export function startServer(opts: ServerOptions): Promise<{ server: ReturnType<typeof createServer>; port: number }> {
  const server = createApp(opts);
  const port = opts.port ?? 3737;
  const host = opts.host ?? '127.0.0.1';
  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({ server, port: actualPort });
    });
  });
}
