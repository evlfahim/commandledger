import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LedgerStore } from '../src/core/ledger.js';
import { findSecrets, extractVariables, listVariables, renderSnippet, promoteRun, SecretGuardError } from '../src/core/snippets.js';

let dir: string;
let store: LedgerStore;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cl-snippets-'));
  store = new LedgerStore(join(dir, 'test.db'));
});
afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('findSecrets', () => {
  it('detects tokens and keys', () => {
    const s = findSecrets('curl -H "Authorization: token ghp_abcdefghijklmnopqrstuvwxyz123456" https://api.example.com');
    expect(s.some((x) => x.type === 'github-token')).toBe(true);
  });
  it('detects password assignments', () => {
    const s = findSecrets('export PASSWORD=supersecretvalue123');
    expect(s.some((x) => x.type === 'password-assignment')).toBe(true);
  });
  it('returns empty for clean commands', () => {
    expect(findSecrets('npm run build')).toEqual([]);
  });
});

describe('extractVariables / listVariables / renderSnippet', () => {
  it('replaces values with {{vars}}', () => {
    const cmd = extractVariables('git clone https://github.com/acme/widgets.git', { repo: 'https://github.com/acme/widgets.git' });
    expect(cmd).toBe('git clone {{repo}}');
    expect(listVariables(cmd)).toEqual(['repo']);
  });
  it('renders snippet with values', () => {
    expect(renderSnippet('git clone {{repo}}', { repo: 'x' })).toBe('git clone x');
  });
});

describe('promoteRun', () => {
  it('promotes a clean run to a snippet', () => {
    const id = store.addRun({ command: 'npm run build', exitCode: 0, durationMs: 100, cwd: '/tmp' });
    const res = promoteRun(store, id, { title: 'build' });
    expect(res.snippet.title).toBe('build');
    expect(res.snippet.runId).toBe(id);
    expect(res.secrets).toEqual([]);
  });
  it('blocks promotion when secrets found', () => {
    const id = store.addRun({ command: 'export TOKEN=ghp_abcdefghijklmnopqrstuvwxyz123456', exitCode: 0, durationMs: 1, cwd: '/tmp' });
    expect(() => promoteRun(store, id)).toThrow(SecretGuardError);
  });
  it('promotes with allowSecrets', () => {
    const id = store.addRun({ command: 'export TOKEN=ghp_abcdefghijklmnopqrstuvwxyz123456', exitCode: 0, durationMs: 1, cwd: '/tmp' });
    const res = promoteRun(store, id, { allowSecrets: true });
    expect(res.snippet.command).toContain('ghp_');
  });
  it('throws for unknown run', () => {
    expect(() => promoteRun(store, 999)).toThrow();
  });
});

describe('promoteRun with submitted command', () => {
  it('uses submitted command for snippet and secret guard', () => {
    const id = store.addRun({ command: 'hello', exitCode: 0, durationMs: 1, cwd: '/tmp' });
    const res = promoteRun(store, id, { command: 'echo token=abc123password', allowSecrets: true });
    expect(res.command).toBe('echo token=abc123password');
    expect(res.snippet.command).toBe('echo token=abc123password');
    expect(res.secrets.length).toBeGreaterThan(0);
  });
  it('blocks promotion when submitted command has secrets', () => {
    const id = store.addRun({ command: 'hello', exitCode: 0, durationMs: 1, cwd: '/tmp' });
    expect(() => promoteRun(store, id, { command: 'echo token=abc123password' })).toThrow(SecretGuardError);
  });
});
