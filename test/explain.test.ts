import { describe, it, expect } from 'vitest';
import { explainFailure, explainRun } from '../src/core/explain.js';

describe('explainFailure', () => {
  it('matches output patterns (permission denied)', () => {
    const e = explainFailure({ command: 'ls', exitCode: 1, outputTail: 'bash: /x: Permission denied' });
    expect(e.category).toBe('permission-denied');
  });

  it('matches output patterns (module not found)', () => {
    const e = explainFailure({ command: 'node app.js', exitCode: 1, outputTail: "Error: Cannot find module './foo'" });
    expect(e.category).toBe('module-not-found');
  });

  it('matches output patterns (test failure)', () => {
    const e = explainFailure({ command: 'npm test', exitCode: 1, outputTail: 'FAIL src/x.test.ts\n1 test failed' });
    expect(e.category).toBe('test-failure');
  });

  it('falls back to exit-code rules', () => {
    expect(explainFailure({ command: 'x', exitCode: 127, outputTail: '' }).category).toBe('not-found');
    expect(explainFailure({ command: 'x', exitCode: 126, outputTail: '' }).category).toBe('not-executable');
    expect(explainFailure({ command: 'x', exitCode: 124, outputTail: '' }).category).toBe('timeout');
    expect(explainFailure({ command: 'x', exitCode: 137, outputTail: '' }).category).toBe('killed');
  });

  it('handles signal exits > 128', () => {
    const e = explainFailure({ command: 'x', exitCode: 130, outputTail: '' });
    expect(e.category).toBe('signal');
    expect(e.reason).toContain('signal 2');
  });

  it('unknown exit code fallback', () => {
    const e = explainFailure({ command: 'x', exitCode: 42, outputTail: '' });
    expect(e.category).toBe('unknown');
    expect(e.reason).toContain('42');
  });
});

describe('explainRun', () => {
  it('returns null for successful runs', () => {
    expect(explainRun({ id: 1, command: 'ls', exitCode: 0, durationMs: 1, cwd: '/', outputTail: '', timestamp: 0, rerunOf: null })).toBeNull();
  });

  it('explains failed runs', () => {
    const e = explainRun({ id: 1, command: 'x', exitCode: 127, durationMs: 1, cwd: '/', outputTail: '', timestamp: 0, rerunOf: null });
    expect(e?.category).toBe('not-found');
  });
});
