import type { LedgerStore, Run, Snippet } from './ledger.js';

export interface SecretMatch {
  value: string;
  type: string;
  index: number;
}

export interface PromoteOptions {
  command?: string;
  title?: string;
  description?: string;
  variables?: Record<string, string>;
  allowSecrets?: boolean;
}

export interface PromoteResult {
  snippet: Snippet;
  command: string;
  secrets: SecretMatch[];
}

export class SecretGuardError extends Error {
  readonly secrets: SecretMatch[];
  constructor(secrets: SecretMatch[]) {
    super(`Secret guard blocked promotion: ${secrets.length} secret(s) found (${secrets.map((s) => s.type).join(', ')}). Pass allowSecrets: true or provide variables to replace them.`);
    this.name = 'SecretGuardError';
    this.secrets = secrets;
  }
}

const SECRET_PATTERNS: { type: string; re: RegExp }[] = [
  { type: 'github-token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b/g },
  { type: 'openai-key', re: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { type: 'aws-access-key', re: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { type: 'google-api-key', re: /\bAIza[A-Za-z0-9_-]{20,}\b/g },
  { type: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { type: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { type: 'long-hex', re: /\b[0-9a-f]{32,}\b/g },
  { type: 'long-base64', re: /\b[A-Za-z0-9+/]{40,}={0,2}\b/g },
  { type: 'password-assignment', re: /(?:password|passwd|pwd|secret|token|api[_-]?key)\s*[=:]\s*["']?[^\s"']{6,}/gi },
];

export function findSecrets(command: string): SecretMatch[] {
  const found: SecretMatch[] = [];
  for (const { type, re } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(command)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (m[0].length === 0) { re.lastIndex++; continue; }
      const overlaps = found.some((s) => start < s.index + s.value.length && end > s.index);
      if (overlaps) continue;
      found.push({ value: m[0], type, index: start });
    }
  }
  found.sort((a, b) => a.index - b.index);
  return found;
}

export function extractVariables(command: string, variables: Record<string, string>): string {
  let out = command;
  // longest values first so nested replacements don't clash
  const entries = Object.entries(variables).sort((a, b) => b[1].length - a[1].length);
  for (const [name, value] of entries) {
    if (!value) continue;
    const re = new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
    out = out.replace(re, `{{${name}}}`);
  }
  return out;
}

export function listVariables(command: string): string[] {
  const matches = command.match(/\{\{[A-Za-z_][A-Za-z0-9_]*\}\}/g) ?? [];
  return [...new Set(matches.map((m) => m.slice(2, -2)))];
}

export function renderSnippet(command: string, values: Record<string, string>): string {
  let out = command;
  for (const [name, value] of Object.entries(values)) {
    out = out.split(`{{${name}}}`).join(value);
  }
  return out;
}

export function promoteRun(
  store: LedgerStore,
  runId: number,
  opts: PromoteOptions = {}
): PromoteResult {
  const run = store.getRun(runId);
  if (!run) throw new Error(`Run ${runId} not found`);

  const sourceCommand = opts.command ?? run.command;
  const secrets = findSecrets(sourceCommand);
  if (secrets.length > 0 && !opts.allowSecrets) {
    throw new SecretGuardError(secrets);
  }

  const command = extractVariables(sourceCommand, opts.variables ?? {});
  const title = opts.title ?? sourceCommand.slice(0, 60);
  const id = store.addSnippet({
    title,
    command,
    description: opts.description ?? '',
    runId,
  });
  const snippet = store.getSnippet(id)!;
  return { snippet, command, secrets };
}
