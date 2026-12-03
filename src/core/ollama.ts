import type { Run } from './ledger.js';
import { explainRun, Explanation } from './explain.js';

export interface OllamaOptions {
  url?: string;          // default http://127.0.0.1:11434
  model?: string;        // default 'llama3.2'
  timeoutMs?: number;    // default 30_000
  fetchFn?: typeof fetch; // injectable for tests
}

export interface ProviderOptions extends OllamaOptions {
  provider?: 'heuristic' | 'ollama';
  fallbackToHeuristic?: boolean; // default true
}

const DEFAULT_URL = 'http://127.0.0.1:11434';
const DEFAULT_MODEL = 'llama3.2';
const DEFAULT_TIMEOUT = 30_000;

function buildPrompt(run: Run): string {
  return [
    'You are a terminal-error explainer. Given a failed command, explain why it failed in one or two sentences and suggest a fix.',
    'Respond with ONLY a JSON object: {"reason": string, "suggestion": string, "category": string}.',
    '',
    `Command: ${run.command}`,
    `Exit code: ${run.exitCode}`,
    `Duration ms: ${run.durationMs}`,
    `Output tail:\n${run.outputTail || '(empty)'}`,
  ].join('\n');
}

function parseOllamaResponse(text: string): Explanation | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]);
    if (typeof obj.reason !== 'string' || typeof obj.suggestion !== 'string') return null;
    return {
      reason: obj.reason,
      suggestion: obj.suggestion,
      category: typeof obj.category === 'string' ? obj.category : 'ollama',
      matchedPattern: 'ollama',
    };
  } catch {
    return null;
  }
}

export async function explainWithOllama(run: Run, opts: OllamaOptions = {}): Promise<Explanation | null> {
  if (run.exitCode === 0) return null;
  const url = (opts.url ?? process.env.OLLAMA_URL ?? DEFAULT_URL).replace(/\/$/, '');
  const model = opts.model ?? process.env.OLLAMA_MODEL ?? DEFAULT_MODEL;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT;
  const fetchFn = opts.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(`${url}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: buildPrompt(run), stream: false }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json() as { response?: string };
    if (!data.response) return null;
    return parseOllamaResponse(data.response);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Explain a run using the requested provider. Falls back to the heuristic
 * explainer when Ollama is unavailable or returns unparseable output.
 */
export async function explainWithProvider(run: Run, opts: ProviderOptions = {}): Promise<Explanation | null> {
  const provider = opts.provider ?? (process.env.COMMANDLEDGER_EXPLAIN_PROVIDER === 'ollama' ? 'ollama' : 'heuristic');
  if (provider === 'heuristic') return explainRun(run);
  const ollama = await explainWithOllama(run, opts);
  if (ollama) return ollama;
  if (opts.fallbackToHeuristic === false) return null;
  return explainRun(run);
}
