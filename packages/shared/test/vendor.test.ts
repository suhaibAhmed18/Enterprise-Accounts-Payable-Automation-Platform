import { expect, it } from 'vitest';
import { filledIn } from '../src/index.js';

it('knows a blank from a value', () => {
  for (const blank of ['', '  ', '[Your company name]', ' [Street, city, state and ZIP code] ']) expect(filledIn(blank)).toBeNull();
  for (const value of ['Example Software LLC', 'Example [Software] LLC']) expect(filledIn(value)).toBe(value);
});
