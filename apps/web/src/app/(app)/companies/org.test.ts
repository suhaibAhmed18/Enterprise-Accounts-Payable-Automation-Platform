import { describe, expect, it } from 'vitest';
import { withChosen } from '@/parts/colleagues';
import type { Person } from '../people/page';
import { timeZones } from '../settings/zones';
import { place, readRate, showRate } from './org';

describe('rates and places', () => {
  it('keeps every digit of a rate', () => {
    expect(showRate('8.8750')).toBe('8.875%');
    expect(showRate('6.0000')).toBe('6%');
  });
  it('reads a rate with or without the sign', () => expect(['6%', ' 8.25 ', '', '%'].map(readRate)).toEqual(['6', '8.25', null, null]));
  it('leaves out what is not known', () => expect([place({ city: 'Holland', state: 'MI' }), place({ city: null, state: 'MI' }), place({ city: null, state: null })]).toEqual(['Holland, MI', 'MI', '']));
});

describe('long lists', () => {
  it('starts with the time zones of the United States and always has the one that is set', () => {
    const zones = timeZones('Mars/Olympus_Mons');
    expect(zones[0]).toEqual({ value: 'America/New_York', label: 'New York, Eastern Time' });
    expect(zones.at(-1)).toEqual({ value: 'Mars/Olympus_Mons', label: 'Mars/Olympus_Mons' });
    expect(new Set(zones.map((z) => z.value)).size).toBe(zones.length);
  });
  it('keeps somebody who was chosen and has left', () => {
    const ann = { id: '1', name: 'Ann', title: null, email: 'ann@b.test' } as Person;
    expect(withChosen([ann], '2', 'Ben')).toEqual([{ value: '1', label: 'Ann', note: 'ann@b.test' }, { value: '2', label: 'Ben', note: 'Not here any more' }]);
    expect(withChosen([ann], '1', 'Ann')).toHaveLength(1);
    expect(withChosen([ann], null, null)).toHaveLength(1);
  });
});
