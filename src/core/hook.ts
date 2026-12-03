import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type Shell = 'zsh' | 'bash';

export const HOOK_BEGIN = '# >>> commandledger >>>';
export const HOOK_END = '# <<< commandledger <<<';

export function getHookSnippet(shell: Shell): string {
  if (shell === 'zsh') {
    return `${HOOK_BEGIN}
autoload -Uz add-zsh-hook
_commandledger_preexec() {
  COMMANDLEDGER_LAST_CMD="$1"
  COMMANDLEDGER_START=$EPOCHSECONDS
}
_commandledger_precmd() {
  local code=$?
  if [[ -n "$COMMANDLEDGER_LAST_CMD" ]]; then
    commandledger record --command "$COMMANDLEDGER_LAST_CMD" --exit-code "$code" --cwd "$PWD" >/dev/null 2>&1 &
    COMMANDLEDGER_LAST_CMD=
  fi
}
add-zsh-hook preexec _commandledger_preexec
add-zsh-hook precmd _commandledger_precmd
${HOOK_END}`;
  }
  return [
    HOOK_BEGIN,
    '_commandledger_hook() {',
    '  local code=$?',
    '  local cmd="$(history 1 | sed -E \'s/^\\s*[0-9]+\\s+//\')"',
    '  if [[ -n "$cmd" ]]; then',
    '    commandledger record --command "$cmd" --exit-code "$code" --cwd "$PWD" >/dev/null 2>&1 &',
    '  fi',
    '}',
    'PROMPT_COMMAND="_commandledger_hook${PROMPT_COMMAND:+; $PROMPT_COMMAND}"',
    HOOK_END,
  ].join('\n');
}

export interface InstallOptions {
  shell: Shell;
  rcPath: string;
}

export interface InstallResult {
  rcPath: string;
  added: boolean;
}

export function installHook(opts: InstallOptions): InstallResult {
  const { rcPath, shell } = opts;
  const snippet = getHookSnippet(shell);
  let content = existsSync(rcPath) ? readFileSync(rcPath, 'utf8') : '';
  if (content.includes(HOOK_BEGIN)) {
    return { rcPath, added: false };
  }
  if (content.length > 0 && !content.endsWith('\n')) content += '\n';
  const dir = dirname(rcPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(rcPath, content + snippet + '\n');
  return { rcPath, added: true };
}

export function removeHook(rcPath: string): boolean {
  if (!existsSync(rcPath)) return false;
  const content = readFileSync(rcPath, 'utf8');
  const begin = content.indexOf(HOOK_BEGIN);
  const end = content.indexOf(HOOK_END);
  if (begin === -1 || end === -1) return false;
  const before = content.slice(0, begin).replace(/\s*$/, '');
  const after = content.slice(end + HOOK_END.length).replace(/^\s*/, '');
  const next = (before ? before + '\n\n' : '') + after;
  writeFileSync(rcPath, next);
  return true;
}

export function detectShell(env: NodeJS.ProcessEnv = process.env): Shell | null {
  const shell = env.SHELL ?? '';
  if (shell.endsWith('zsh')) return 'zsh';
  if (shell.endsWith('bash')) return 'bash';
  return null;
}

export function defaultRcPath(shell: Shell, homeDir: string): string {
  return shell === 'zsh' ? `${homeDir}/.zshrc` : `${homeDir}/.bashrc`;
}
