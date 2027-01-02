import { Worker } from 'node:worker_threads';
import { ReadingError } from './errors.js';
import { limits } from './limits.js';
import { checkFile } from './pages/check.js';
import type { PageImage } from './pages/show.js';
import type { FileType, ReadOptions, Reading } from './types.js';
import type { Answer, Task } from './worker.js';

/**
 * Reads one invoice. The work happens in a thread of its own that ends with the call: after the answer,
 * after an error, when time is up, or when the file turns out to need too much memory.
 */
export async function readInvoice(file: Uint8Array, type: FileType, options: ReadOptions = {}): Promise<Reading> {
  const timeoutMs = options.timeoutMs ?? limits.timeoutMs;
  return (await inThread(file, type, { job: 'read', options: { ...options, timeoutMs } }, { timeoutMs, growthMb: limits.growthMb })) as Reading;
}

/** Turns a picture or a scan into pages that every browser can show, under the same limits and in the same kind of thread. */
export async function pagesOf(file: Uint8Array, type: Exclude<FileType, 'application/pdf'>, options: { maxPages?: number; timeoutMs?: number; /** Ends the work when nobody waits for it any more. */ signal?: AbortSignal } = {}): Promise<PageImage[]> {
  return (await inThread(file, type, { job: 'show', options: { maxPages: options.maxPages } }, { timeoutMs: options.timeoutMs ?? limits.showTimeoutMs, growthMb: limits.showGrowthMb, signal: options.signal })) as PageImage[];
}

async function inThread(file: Uint8Array, type: FileType, what: Pick<Task, 'job' | 'options'>, { timeoutMs, growthMb, signal }: { timeoutMs: number; growthMb: number; signal?: AbortSignal }): Promise<Reading | PageImage[]> {
  checkFile(file, type);
  if (signal?.aborted) throw stopped();
  // The caller keeps its bytes; the copy moves into the thread.
  const copy = new Uint8Array(file);
  const task: Task = { file: copy, type, ...what };
  const worker = new Worker(new URL('./worker.js', import.meta.url), {
    workerData: task,
    transferList: [copy.buffer],
    resourceLimits: { maxOldGenerationSizeMb: limits.heapMb },
    execArgv: [],
    stdout: true,
    stderr: true,
  });
  let timer: NodeJS.Timeout | undefined;
  let watch: NodeJS.Timeout | undefined;
  try {
    return await new Promise<Reading | PageImage[]>((resolve, reject) => {
      timer = setTimeout(() => reject(new ReadingError('timeout', `Reading this file took longer than ${Math.round(timeoutMs / 1000)} seconds and was stopped. Enter the invoice by hand or send a smaller file.`)), timeoutMs);
      // Pictures and unpacked data live outside of the heap limit, so the whole process is watched.
      const before = process.memoryUsage.rss();
      watch = setInterval(() => {
        if (process.memoryUsage.rss() - before > growthMb * 1024 * 1024) reject(tooHeavy());
      }, 200);
      signal?.addEventListener('abort', () => reject(stopped()), { once: true });
      worker.once('message', (answer: Answer) => {
        if ('result' in answer) resolve(answer.result);
        else reject(new ReadingError(answer.code, answer.message));
      });
      worker.once('error', (error: NodeJS.ErrnoException) => reject(error.code === 'ERR_WORKER_OUT_OF_MEMORY' ? tooHeavy() : broken()));
      worker.once('exit', () => reject(broken()));
      worker.stdout.resume();
      worker.stderr.resume();
    });
  } finally {
    clearTimeout(timer);
    clearInterval(watch);
    await worker.terminate();
  }
}

const stopped = () => new ReadingError('timeout', 'Nobody waited for this page any more.');
const tooHeavy = () => new ReadingError('too_large', 'This file needs more memory than an invoice should. Ask the sender for a simpler copy.');
const broken = () => new ReadingError('damaged', 'This file could not be read. Ask the sender for a new copy.');
