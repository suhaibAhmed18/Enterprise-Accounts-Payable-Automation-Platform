import { heldout as made } from './heldout/index.js';
import type { Layout } from './kit/layout.js';
import { reviewed as first } from './reviewed/index.js';
import { tuned } from './tuned/index.js';

/**
 * Who has seen what. The tuned layouts were made together with the reader. Two more sets were made by
 * someone who did not know it. The first was measured unseen once and then opened. Of the second every
 * other layout was opened, chosen by its position alone; the rest stays closed and gives the final numbers.
 */
const reviewed: Layout[] = [...first, ...made.filter((_, i) => i % 2 === 1)];
const heldout: Layout[] = made.filter((_, i) => i % 2 === 0);

export const sets = { tuned, reviewed, heldout };
