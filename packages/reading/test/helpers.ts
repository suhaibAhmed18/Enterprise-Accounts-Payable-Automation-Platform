import type { FieldName, Reading } from '../src/types.js';
import type { Layout, Sample } from '../accuracy/kit/layout.js';
import { harder } from '../accuracy/tuned/harder.js';
import { strange } from '../accuracy/tuned/strange.js';
import { tuned } from '../accuracy/tuned/index.js';

export const PDF = 'application/pdf' as const;

export function sample(id: string, seed = 1): Promise<Sample> {
  const layout = [...tuned, ...harder, ...strange].find((l: Layout) => l.id === id);
  if (!layout) throw new Error(`No layout called ${id}`);
  return layout.make(seed);
}

/** Only the values, to compare them with what the page says. */
export const valuesOf = (reading: Pick<Reading, 'fields'>, names: FieldName[]) => Object.fromEntries(names.map((name) => [name, reading.fields[name]?.value]));
