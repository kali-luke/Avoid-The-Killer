import type { ValidAnswerEntry } from './types.js';

export interface ResolvedAnswer {
  raw: string;
  normalized: string;
  canonical: string | null;
  isValidForClip: boolean;
}

export interface MatchCheckResult {
  matched: boolean;
  method: 'canonical' | 'exact' | 'fuzzy' | null;
}

const LEADING_ARTICLES = /^(?:a|an|the|colour|color)\s+/i;

export function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(LEADING_ARTICLES, '')
    .trim();
}

export function singularizeWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) {
    return word.slice(0, -3) + 'y';
  }
  if (word.endsWith('ss') || word.endsWith('us') || word.endsWith('is')) {
    return word;
  }
  if (word.endsWith('es') && /(?:ch|sh|x|z|o)es$/.test(word)) {
    return word.slice(0, -2);
  }
  if (word.endsWith('s')) {
    return word.slice(0, -1);
  }
  return word;
}

export function normalizeSingular(text: string): string {
  const norm = normalizeText(text);
  if (!norm) return '';
  return norm.split(' ').map(singularizeWord).join(' ');
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }

  return prev[b.length];
}

function allowedEditDistance(a: string, b: string): number {
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen >= 6) return 2;
  if (minLen >= 4) return 1;
  // Allow single dropped letter on a 4+ char target (e.g., "blu" -> "blue", "grn" -> nope dist 2)
  if (minLen === 3 && maxLen === 4) return 1;
  return 0;
}

/**
 * Resolves a raw free-text answer against a clip's curated validAnswers list.
 * Supports case-insensitivity, punctuation/article stripping, pluralisation,
 * curated aliases/synonyms, modifier phrases ("dark green" -> "green"), and typo tolerance.
 */
export function resolveAnswer(
  raw: string,
  validAnswers: ValidAnswerEntry[]
): ResolvedAnswer {
  const normalized = normalizeText(raw);
  if (!normalized) {
    return { raw, normalized: '', canonical: null, isValidForClip: false };
  }

  const normalizedSing = normalizeSingular(normalized);

  // Build normalized candidate table
  const candidates: { canonical: string; form: string; singForm: string }[] = [];
  for (const entry of validAnswers) {
    const canonNorm = normalizeText(entry.canonical);
    if (canonNorm) {
      candidates.push({
        canonical: entry.canonical,
        form: canonNorm,
        singForm: normalizeSingular(canonNorm),
      });
    }
    for (const alias of entry.aliases) {
      const aliasNorm = normalizeText(alias);
      if (aliasNorm) {
        candidates.push({
          canonical: entry.canonical,
          form: aliasNorm,
          singForm: normalizeSingular(aliasNorm),
        });
      }
    }
  }

  // 1. Exact match on normalized or singularized form
  for (const c of candidates) {
    if (c.form === normalized || c.singForm === normalizedSing) {
      return {
        raw,
        normalized,
        canonical: c.canonical,
        isValidForClip: true,
      };
    }
  }

  // 2. Modifier phrase match: e.g. "bright green" or "big fluffy rabbit" -> matches unique canonical token
  const tokens = normalized.split(' ');
  const singTokens = normalizedSing.split(' ');
  if (tokens.length > 1) {
    const matchedCanonicals = new Set<string>();
    for (const c of candidates) {
      if (
        !c.form.includes(' ') &&
        (tokens.includes(c.form) || singTokens.includes(c.singForm))
      ) {
        matchedCanonicals.add(c.canonical);
      }
    }
    if (matchedCanonicals.size === 1) {
      const only = Array.from(matchedCanonicals)[0];
      return {
        raw,
        normalized,
        canonical: only,
        isValidForClip: true,
      };
    }
  }

  // 3. Fuzzy typo match against candidates
  let bestCanonical: string | null = null;
  let bestScore = Infinity;
  let tied = false;

  for (const c of candidates) {
    const maxDist = allowedEditDistance(normalizedSing, c.singForm);
    if (maxDist === 0) continue;
    const dist = levenshteinDistance(normalizedSing, c.singForm);
    if (dist <= maxDist) {
      // Slightly favor candidates sharing the same first and last character (e.g. "gren" -> "green" over "grey")
      const sameBoundaries =
        normalizedSing[0] === c.singForm[0] &&
        normalizedSing[normalizedSing.length - 1] === c.singForm[c.singForm.length - 1];
      const score = dist * 10 + (sameBoundaries ? 0 : 2);

      if (score < bestScore) {
        bestScore = score;
        bestCanonical = c.canonical;
        tied = false;
      } else if (score === bestScore && bestCanonical !== c.canonical) {
        tied = true;
      }
    }
  }

  if (bestCanonical && !tied) {
    return {
      raw,
      normalized,
      canonical: bestCanonical,
      isValidForClip: true,
    };
  }

  return {
    raw,
    normalized,
    canonical: null,
    isValidForClip: false,
  };
}

/**
 * Determines whether a survivor's resolved answer matches the killer's resolved answer.
 */
export function answersMatch(
  survivor: ResolvedAnswer,
  killer: ResolvedAnswer
): MatchCheckResult {
  if (!survivor.normalized || !killer.normalized) {
    return { matched: false, method: null };
  }

  // Both resolved to a known canonical answer for this clip
  if (survivor.canonical && killer.canonical) {
    if (survivor.canonical.toLowerCase() === killer.canonical.toLowerCase()) {
      return { matched: true, method: 'canonical' };
    }
    return { matched: false, method: null };
  }

  // Fallback direct comparison when at least one answer is unlisted free-text
  const sSing = normalizeSingular(survivor.normalized);
  const kSing = normalizeSingular(killer.normalized);

  if (survivor.normalized === killer.normalized || sSing === kSing) {
    return { matched: true, method: 'exact' };
  }

  const maxDist = allowedEditDistance(sSing, kSing);
  if (maxDist > 0 && levenshteinDistance(sSing, kSing) <= maxDist) {
    return { matched: true, method: 'fuzzy' };
  }

  return { matched: false, method: null };
}
