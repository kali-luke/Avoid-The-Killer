import { describe, expect, it } from 'vitest';
import { answersMatch, normalizeText, resolveAnswer } from '../shared/matching.js';
import type { ValidAnswerEntry } from '../shared/types.js';

const COLOUR_POOL: ValidAnswerEntry[] = [
  { canonical: 'Green', aliases: ['dark green', 'light green', 'lime', 'emerald'] },
  { canonical: 'Blue', aliases: ['navy', 'sky blue', 'cyan', 'turquoise'] },
  { canonical: 'Red', aliases: ['crimson', 'scarlet', 'maroon'] },
  { canonical: 'Grey', aliases: ['gray', 'silver'] },
  { canonical: 'Yellow', aliases: ['gold', 'amber'] },
];

const GENDER_POOL: ValidAnswerEntry[] = [
  { canonical: 'Male', aliases: ['man', 'boy', 'guy', 'men', 'boys'] },
  { canonical: 'Female', aliases: ['woman', 'girl', 'lady', 'women', 'girls'] },
];

describe('answer matching & normalisation', () => {
  it('normalizes casing, punctuation, and leading articles', () => {
    expect(normalizeText('  The Green! ')).toBe('green');
    expect(normalizeText('A dark-green')).toBe('dark green');
    expect(normalizeText('Colour Blue?')).toBe('blue');
  });

  it('maps synonyms and UK/US spellings to the same canonical answer', () => {
    const p1 = resolveAnswer('dark green', COLOUR_POOL);
    const k1 = resolveAnswer('emerald', COLOUR_POOL);
    expect(p1.canonical).toBe('Green');
    expect(k1.canonical).toBe('Green');
    expect(answersMatch(p1, k1)).toEqual({ matched: true, method: 'canonical' });

    const uk = resolveAnswer('grey', COLOUR_POOL);
    const us = resolveAnswer('GRAY', COLOUR_POOL);
    expect(answersMatch(uk, us).matched).toBe(true);
  });

  it('handles modifier phrases like "bright red" without falsely matching ambiguous pairs', () => {
    expect(resolveAnswer('bright red', COLOUR_POOL).canonical).toBe('Red');
    // Contains both blue and green -> ambiguous, should not arbitrarily guess
    expect(resolveAnswer('blue green', COLOUR_POOL).canonical).toBeNull();
  });

  it('tolerates realistic spelling typos', () => {
    expect(resolveAnswer('gren', COLOUR_POOL).canonical).toBe('Green');
    expect(resolveAnswer('yello', COLOUR_POOL).canonical).toBe('Yellow');
    expect(resolveAnswer('turqoise', COLOUR_POOL).canonical).toBe('Blue');
  });

  it('does not falsely match short distinct words or opposite genders', () => {
    const man = resolveAnswer('man', GENDER_POOL);
    const woman = resolveAnswer('woman', GENDER_POOL);
    expect(man.canonical).toBe('Male');
    expect(woman.canonical).toBe('Female');
    expect(answersMatch(man, woman).matched).toBe(false);

    const red = resolveAnswer('red', COLOUR_POOL);
    const bed = resolveAnswer('bed', COLOUR_POOL);
    expect(bed.canonical).toBeNull();
    expect(answersMatch(bed, red).matched).toBe(false);
  });

  it('falls back to direct fuzzy matching for unlisted free-text answers', () => {
    const s = resolveAnswer('pineaple', COLOUR_POOL);
    const k = resolveAnswer('pineapple', COLOUR_POOL);
    expect(s.isValidForClip).toBe(false);
    expect(answersMatch(s, k)).toEqual({ matched: true, method: 'fuzzy' });
  });
});
