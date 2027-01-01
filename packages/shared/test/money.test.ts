import { expect, it } from 'vitest';
import { amount, cents, day, dec, optional, percentAbove, price, same, showMoney, showPercent, showQuantity, sum, text } from '../src/index.js';

it('adds without losing a cent', () => {
  expect(cents(sum(['0.1', '0.2']))).toBe('0.30');
  expect(cents(dec('1.005'))).toBe('1.01');
  expect(cents('-1.005')).toBe('-1.01');
  expect(same('17112.4', '17112.40')).toBe(true);
});
it('shows amounts the American way', () => {
  expect(showMoney('17112.4')).toBe('$17,112.40');
  expect(showMoney('-5')).toBe('-$5.00');
  expect(showMoney('0.01234', 'USD', { price: true })).toBe('$0.01234');
  expect(showMoney('46.5', 'USD', { price: true })).toBe('$46.50');
  expect(showMoney('9999999999999.99')).toBe('$9,999,999,999,999.99');
  expect(showQuantity('12000')).toBe('12,000');
  expect(showPercent(percentAbove('46.50', '42'))).toBe('10.7%');
  expect(showPercent(percentAbove('1', '0'))).toBe('100%');
});
it('refuses what is not an amount', () => {
  for (const bad of ['', '1,000.00', '1.005', 'NaN', '1e5', 'Infinity', '12345678901234']) expect(amount.safeParse(bad).success, bad).toBe(false);
  expect(price.parse(' 0.00125 ')).toBe('0.00125');
});
it('refuses days that do not exist and hidden characters', () => {
  expect(day.safeParse('2027-02-30').success).toBe(false);
  expect(day.safeParse('2028-02-29').success).toBe(true);
  expect(text('a name').safeParse('Cas\u202Ecade').success).toBe(false);
  expect(optional().parse('  ')).toBeNull();
  expect(optional().parse(undefined)).toBeNull();
});
