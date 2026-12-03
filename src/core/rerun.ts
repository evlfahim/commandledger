import { LedgerStore, Run } from './ledger.js';
import { captureCommand, CaptureOptions, CaptureResult } from './capture.js';

export interface RerunResult {
  id: number;
  run: Run;
  result: CaptureResult;
}

/**
 * Re-execute a past run with the same command and cwd, store the fresh run
 * in the ledger (linked via rerunOf) and return it.
 */
export async function rerunRun(
  store: LedgerStore,
  runId: number,
  opts: Partial<CaptureOptions> = {}
): Promise<RerunResult> {
  const original = store.getRun(runId);
  if (!original) throw new Error(`Run ${runId} not found`);
  const result = await captureCommand({
    command: original.command,
    cwd: opts.cwd ?? original.cwd,
    timeoutMs: opts.timeoutMs,
    maxOutputBytes: opts.maxOutputBytes,
    shell: opts.shell,
  });
  const id = store.addRun({
    command: original.command,
    exitCode: result.exitCode,
    durationMs: result.durationMs,
    cwd: opts.cwd ?? original.cwd,
    outputTail: result.outputTail,
    rerunOf: runId,
  });
  const run = store.getRun(id)!;
  return { id, run, result };
}
