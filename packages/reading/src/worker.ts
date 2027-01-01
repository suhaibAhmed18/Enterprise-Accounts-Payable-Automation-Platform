import { parentPort, workerData } from 'node:worker_threads';
import { readDocument } from './document.js';
import { ReadingError, type ReadingErrorCode } from './errors.js';
import { type PageImage, showPages } from './pages/show.js';
import type { FileType, ReadOptions, Reading } from './types.js';

export interface Task {
  job: 'read' | 'show';
  file: Uint8Array;
  type: FileType;
  options: ReadOptions;
}

export type Answer = { result: Reading | PageImage[] } | { code: ReadingErrorCode; message: string };

const { job, file, type, options } = workerData as Task;

const answer = await (job === 'read' ? readDocument(file, type, options) : showPages(file, type, options.maxPages)).then(
  (result): Answer => ({ result }),
  (error: unknown): Answer =>
    error instanceof ReadingError
      ? { code: error.code, message: error.message }
      : { code: 'damaged', message: 'This file could not be read. Ask the sender for a new copy.' },
);
parentPort!.postMessage(answer);
