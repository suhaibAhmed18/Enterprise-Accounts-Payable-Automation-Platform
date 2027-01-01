import type { Layout } from '../kit/layout.js';
import { bills } from './bills.js';
import { credits } from './credits.js';
import { services } from './services.js';
import { trade } from './trade.js';

/** Invoices the reader was never tuned on. The ids say nothing about them on purpose. */
export const reviewed: Layout[] = [...trade, ...services, ...bills, ...credits];
