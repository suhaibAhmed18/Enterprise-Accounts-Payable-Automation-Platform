import type { Layout } from '../kit/layout.js';
import { classic } from './classic.js';
import { forms } from './forms.js';
import { harder } from './harder.js';
import { service } from './service.js';
import { trade } from './trade.js';

export const tuned: Layout[] = [...classic, ...trade, ...service, ...harder, ...forms];
