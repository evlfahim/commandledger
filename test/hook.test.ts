import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  installHook,
  removeHook,
  getHookSnippet,
  detectShell,
  defaultRcPath,
  HOOK_BEGIN,
  HOOK_END,
} from '../src/core/hook.js';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'commandledger-hook-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('getHookSnippet', () => {
  it('produces zsh snippet with preexec/precmd hooks', () => {
    const s = getHookSnippet('zsh');
    expect(s).toContain('preexec');
    expect(s).toContain('precmd');
    expect(s).toContain(HOOK_BEGIN);
    expect(s).toContain(HOOK_END);
  });

  it('produces bash snippet with PROMPT_COMMAND', () => {
    const s = getHookSnippet('bash');
    expect(s).toContain('PROMPT_COMMAND');
    expect(s).toContain(HOOK_BEGIN);
  });
});

describe('installHook', () => {
  it('creates rc file and appends hook', () => {
    const rc = join(dir, '.zshrc');
    const res = installHook({ shell: 'zsh', rcPath: rc });
    expect(res.added).toBe(true);
    const content = readFileSync(rc, 'utf8');
    expect(content).toContain(HOOK_BEGIN);
    expect(content).toContain('commandledger record');
  });

  it('is idempotent', () => {
    const rc = join(dir, '.bashrc');
    installHook({ shell: 'bash', rcPath: rc });
    const res = installHook({ shell: 'bash', rcPath: rc });
    expect(res.added).toBe(false);
    const content = readFileSync(rc, 'utf8');
    expect(content.match(new RegExp(HOOK_BEGIN, 'g'))?.length).toBe(1);
  });

  it('preserves existing rc content', () => {
    const rc = join(dir, '.bashrc');
    writeFileSync(rc, 'export FOO=bar\n');
    installHook({ shell: 'bash', rcPath: rc });
    const content = readFileSync(rc, 'utf8');
    expect(content).toContain('export FOO=bar');
    expect(content).toContain(HOOK_BEGIN);
  });
});

describe('removeHook', () => {
  it('removes the hook block and keeps other content', () => {
    const rc = join(dir, '.zshrc');
    writeFileSync(rc, 'export FOO=bar\n');
    installHook({ shell: 'zsh', rcPath: rc });
    const removed = removeHook(rc);
    expect(removed).toBe(true);
    const content = readFileSync(rc, 'utf8');
    expect(content).toContain('export FOO=bar');
    expect(content).not.toContain(HOOK_BEGIN);
  });

  it('returns false when no hook present', () => {
    const rc = join(dir, '.zshrc');
    writeFileSync(rc, 'export FOO=bar\n');
    expect(removeHook(rc)).toBe(false);
  });
});

describe('detectShell / defaultRcPath', () => {
  it('detects zsh and bash', () => {
    expect(detectShell({ SHELL: '/bin/zsh' } as NodeJS.ProcessEnv)).toBe('zsh');
    expect(detectShell({ SHELL: '/bin/bash' } as NodeJS.ProcessEnv)).toBe('bash');
    expect(detectShell({ SHELL: '/bin/fish' } as NodeJS.ProcessEnv)).toBeNull();
  });

  it('maps shell to rc path', () => {
    expect(defaultRcPath('zsh', '/home/u')).toBe('/home/u/.zshrc');
    expect(defaultRcPath('bash', '/home/u')).toBe('/home/u/.bashrc');
  });
});
