import { describe, expect, it } from 'vitest';
import { judgePassword, MIN_PASSWORD } from '../src/index.js';

const about = { email: 'marcus.bell@northfield.example', name: 'Marcus Bell' };
const level = (p: string) => judgePassword(p, about).level;

describe('a password', () => {
  it('is too short, and says how much is missing', () => {
    expect(judgePassword('river stone', about)).toEqual({ level: 0, say: '1 more character.' });
    expect(judgePassword('river', about).say).toBe(`${MIN_PASSWORD - 5} more characters.`);
    expect(judgePassword('', about).level).toBe(0);
  });
  it('is refused when it is one of the first that somebody tries', () => {
    for (const p of ['password1234', 'Password!2027', 'qwerty123456', 'aaaaaaaaaaaaaaaa', 'Welcome12345!', '123456789012']) expect(level(p), p).toBe(0);
  });
  it('is refused when it is mostly the own name', () => {
    expect(level('MarcusBell12')).toBe(0);
    expect(level('marcus.bell2027')).toBe(0);
  });
  it('gets better with more words, not with the same one again', () => {
    expect(level('river stone lamp')).toBeGreaterThan(0);
    expect(level('river stone lamp window')).toBe(3);
    expect(level('river river river river')).toBeLessThan(3);
    const steps = ['river stone ', 'river stone lamp', 'river stone lamp window'].map(level);
    expect(steps).toEqual([...steps].sort());
  });
});
