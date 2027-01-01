import type { Layout } from '../kit/layout.js';
import { first } from './a.js';
import { second } from './b.js';
import { third } from './c.js';
import { fourth } from './d.js';

/** Kept apart from everything the reader is tuned on. Do not look at these when a reading fails; add to the other sets instead. */
export const heldout: Layout[] = [...first, ...second, ...third, ...fourth];
