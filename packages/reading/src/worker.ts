import { parentPort, workerData } from 'node:worker_threads';
import { readDocument } from './document.js';
import { ReadingError, type ReadingErrorCode } from './errors.js';
import type { FileType, ReadOptions, Reading } from './types.js';

export interface Task {
  file: Uint8Array;
  type: FileType;
  options: ReadOptions;
}

export type Answer = { reading: Reading } | { code: ReadingErrorCode; message: string };

const { file, type, options } = workerData as Task;

const answer = await readDocument(file, type, options).then(
  (reading): Answer => ({ reading }),
  (error: unknown): Answer =>
    error instanceof ReadingError
      ? { code: error.code, message: error.message }
      : { code: 'damaged', message: 'This file could not be read. Ask the sender for a new copy.' },
);
parentPort!.postMessage(answer);
