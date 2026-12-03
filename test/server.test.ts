import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { LedgerStore } from '../src/core/ledger.js';
import { startServer } from '../src/core/server.js';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import type { Server } from 'node:http';

const webDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'web');

describe('web server', () => {
  let store: LedgerStore;
  let server: Server;
  let base: string;

  beforeEach(async () => {
    store = new LedgerStore(':memory:');
    store.addRun({ command: 'echo hi', exitCode: 0, durationMs: 5, cwd: '/tmp', outputTail: 'hi' });
    store.addRun({ command: 'false', exitCode: 1, durationMs: 3, cwd: '/tmp', outputTail: 'error' });
    const started = await startServer({ store, webDir, port: 0 });
    server = started.server;
    base = `http://127.0.0.1:${started.port}`;
  });

  afterEach(() => { server.close(); store.close(); });

  it('serves index.html', async () => {
    const res = await fetch(base + '/');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('CommandLedger');
  });

  it('lists runs via API', async () => {
    const res = await fetch(base + '/api/runs');
    const data = await res.json();
    expect(data.total).toBe(2);
    expect(data.runs).toHaveLength(2);
  });

  it('filters runs by exit code', async () => {
    const res = await fetch(base + '/api/runs?exitCode=1');
    const data = await res.json();
    expect(data.total).toBe(1);
    expect(data.runs[0].command).toBe('false');
  });

  it('returns run detail with explanation', async () => {
    const res = await fetch(base + '/api/runs/2');
    const data = await res.json();
    expect(data.run.command).toBe('false');
    expect(data.explanation).toBeTruthy();
  });

  it('promotes a run to snippet', async () => {
    const res = await fetch(base + '/api/runs/1/promote', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}' });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.snippet.title).toBeTruthy();
  });

  it('lists snippets', async () => {
    await fetch(base + '/api/runs/1/promote', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}' });
    const res = await fetch(base + '/api/snippets');
    const data = await res.json();
    expect(data.snippets).toHaveLength(1);
  });

  it('uses submitted command for snippet and secret guard', async () => {
    const res = await fetch(base + '/api/runs/1/promote', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ command: 'echo token=abc123password' }) });
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.secrets.length).toBeGreaterThan(0);
  });

  it('promotes submitted command with allowSecrets', async () => {
    const res = await fetch(base + '/api/runs/1/promote', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ command: 'echo token=abc123password', allowSecrets: true }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.command).toBe('echo token=abc123password');
    expect(data.snippet.command).toBe('echo token=abc123password');
  });
});
