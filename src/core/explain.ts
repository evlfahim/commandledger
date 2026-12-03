import type { Run } from './ledger.js';

export interface Explanation {
  reason: string;
  category: string;
  suggestion: string;
  matchedPattern?: string;
}

interface PatternRule {
  category: string;
  re: RegExp;
  reason: string;
  suggestion: string;
}

const EXIT_CODE_RULES: Record<number, { category: string; reason: string; suggestion: string }> = {
  1: { category: 'general-error', reason: 'The command exited with code 1 (general error).', suggestion: 'Check the output tail for the error message and fix the underlying cause.' },
  2: { category: 'usage-error', reason: 'The command exited with code 2 (usage/misuse error).', suggestion: 'Check the command syntax and arguments — the command was likely invoked incorrectly.' },
  126: { category: 'not-executable', reason: 'The command was found but could not be executed (exit 126).', suggestion: 'Check file permissions — the file may not be executable.' },
  127: { category: 'not-found', reason: 'The command was not found (exit 127).', suggestion: 'Check that the command exists and is on your PATH.' },
  128: { category: 'signal', reason: 'The command was terminated by a signal (exit 128+).', suggestion: 'Check the signal that killed the process (e.g. 130 = Ctrl-C, 137 = OOM kill).' },
  137: { category: 'killed', reason: 'The command was killed (exit 137, likely OOM or SIGKILL).', suggestion: 'Check memory usage — the process may have been killed for exceeding memory limits.' },
  139: { category: 'segfault', reason: 'The command crashed with a segmentation fault (exit 139).', suggestion: 'The program crashed; check the output tail and consider reporting a bug.' },
  124: { category: 'timeout', reason: 'The command timed out (exit 124).', suggestion: 'The command ran longer than the allowed limit; try a longer timeout or investigate the slow step.' },
};

const OUTPUT_RULES: PatternRule[] = [
  { category: 'module-not-found', re: /\b(module not found|cannot find module|cannot resolve|failed to load)\b/i, reason: 'A required module or dependency is missing.', suggestion: 'Install the missing dependency (e.g. npm install) or check the import path.' },
  { category: 'not-found', re: /\b(command not found|not found|no such file|cannot find|ENOENT)\b/i, reason: 'A file, directory or command could not be found.', suggestion: 'Check the path or command name; verify the file exists and is on PATH.' },
  { category: 'permission-denied', re: /\b(permission denied|EACCES|access denied|operation not permitted)\b/i, reason: 'Permission denied — the process lacked the required access.', suggestion: 'Check file permissions or run with appropriate privileges.' },
  { category: 'syntax-error', re: /\b(syntax error|unexpected token|parse error|unexpected end of input)\b/i, reason: 'A syntax error was detected in the input.', suggestion: 'Check the file or command for a syntax error near the reported location.' },
  { category: 'type-error', re: /\b(typeerror|type error|cannot read propert|is not a function|is not defined)\b/i, reason: 'A type/reference error occurred.', suggestion: 'Check the variable or function referenced in the error message.' },
  { category: 'network-error', re: /\b(network|econnrefused|enotfound|etimedout|connection refused|could not resolve|timed out|timeout)\b/i, reason: 'A network or connectivity error occurred.', suggestion: 'Check your network connection and that the remote host is reachable.' },
  { category: 'test-failure', re: /\b(test(s)? (failed|failure|failing)|assert(ion)?(ion)? failed|expected .* to)\b/i, reason: 'A test failed.', suggestion: 'Read the failing assertion output and fix the code or the test expectation.' },
  { category: 'build-error', re: /\b(error(s)? (compiling|building|while compiling)|failed to compile|build failed|tsc|typescript)\b/i, reason: 'A build or compilation error occurred.', suggestion: 'Fix the reported compile errors; check the file and line numbers in the output.' },
  { category: 'out-of-memory', re: /\b(out of memory|oom|heap|memory allocation|allocation failed)\b/i, reason: 'The process ran out of memory.', suggestion: 'Reduce memory usage, increase the heap limit, or split the work into smaller chunks.' },
  { category: 'disk-full', re: /\b(no space left|disk full|ENOSPC|quota exceeded)\b/i, reason: 'The disk is full or quota exceeded.', suggestion: 'Free up disk space or increase the quota.' },
];

export function explainFailure(run: Pick<Run, 'command' | 'exitCode' | 'outputTail'>): Explanation {
  const output = run.outputTail ?? '';
  for (const rule of OUTPUT_RULES) {
    if (rule.re.test(output)) {
      return { category: rule.category, reason: rule.reason, suggestion: rule.suggestion, matchedPattern: rule.category };
    }
  }
  const code = run.exitCode;
  if (code in EXIT_CODE_RULES) {
    const r = EXIT_CODE_RULES[code];
    return { category: r.category, reason: r.reason, suggestion: r.suggestion };
  }
  if (code > 128) {
    return { category: 'signal', reason: `The command was terminated by signal ${code - 128} (exit ${code}).`, suggestion: 'Check the signal that killed the process.' };
  }
  return { category: 'unknown', reason: `The command exited with code ${code}.`, suggestion: 'Inspect the output tail for the error message.' };
}

export function explainRun(run: Run): Explanation | null {
  if (run.exitCode === 0) return null;
  return explainFailure(run);
}
