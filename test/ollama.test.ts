import { describe, it, expect } from 'vitest';
import { explainWithOllama, explainWithProvider } from '../src/core/ollama.js';
import type { Run } from '../src/core/ledger.js';

const run: Run = {
  id: 1,
  command: 'npm test',
  exitCode: 1,
  durationMs: 120,
  cwd: '/tmp',
  outputTail: 'Error: tests failed',
  timestamp: Date.now(),
  rerunOf: null,
};

describe('explainWithOllama', () => {
  it('returns null for exit 0', async () => {
    expect(await explainWithOllama({ ...run, exitCode: 0 })).toBeNull();
  });

  it('parses a valid Ollama JSON response', async () => {
    const fetchFn = async () => new Response(JSON.stringify({ response: '{"reason":"tests failed","suggestion":"fix tests","category":"test-failure"}' }), { status: 200 });
    const out = await explainWithOllama(run, { fetchFn: fetchFn as typeof fetch });
    expect(out?.reason).toBe('tests failed');
    expect(out?.suggestion).toBe('fix tests');
    expect(out?.category).toBe('test-failure');
  });

  it('returns null on network error', async () => {
    const fetchFn = async () => { throw new Error('ECONNREFUSED'); };
    expect(await explainWithOllama(run, { fetchFn: fetchFn as typeof fetch })).toBeNull();
  });

  it('returns null on non-OK response', async () => {
    const fetchFn = async () => new Response('nope', { status: 500 });
    expect(await explainWithOllama(run, { fetchFn: fetchFn as typeof fetch })).toBeNull();
  });

  it('returns null on unparseable response', async () => {
    const fetchFn = async () => new Response(JSON.stringify({ response: 'no json here' }), { status: 200 });
    expect(await explainWithOllama(run, { fetchFn: fetchFn as typeof fetch })).toBeNull();
  });
});

describe('explainWithProvider', () => {
  it('uses heuristic by default', async () => {
    const out = await explainWithProvider(run);
    expect(out?.category).toBeTruthy();
  });

  it('falls back to heuristic when Ollama fails', async () => {
    const fetchFn = async () => { throw new Error('down'); };
    const out = await explainWithProvider(run, { provider: 'ollama', fetchFn: fetchFn as typeof fetch });
    expect(out?.category).toBe('test-failure'); // heuristic matches "tests failed"
  });

  it('returns null when fallback disabled and Ollama fails', async () => {
    const fetchFn = async () => { throw new Error('down'); };
    const out = await explainWithProvider(run, { provider: 'ollama', fallbackToHeuristic: false, fetchFn: fetchFn as typeof fetch });
    expect(out).toBeNull();
  });

  it('uses Ollama result when available', async () => {
    const fetchFn = async () => new Response(JSON.stringify({ response: '{"reason":"ollama reason","suggestion":"ollama fix","category":"ollama"}' }), { status: 200 });
    const out = await explainWithProvider(run, { provider: 'ollama', fetchFn: fetchFn as typeof fetch });
    expect(out?.reason).toBe('ollama reason');
  });
});
