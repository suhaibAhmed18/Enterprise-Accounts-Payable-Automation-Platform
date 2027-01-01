import type { Layout } from '../kit/layout.js';
import { classic } from './classic.js';
import { service } from './service.js';
import { trade } from './trade.js';

export const tuned: Layout[] = [...classic, ...trade, ...service];
