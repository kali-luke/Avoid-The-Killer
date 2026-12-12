import type { ClipCategory } from '../../shared/types';

export interface CategoryMeta {
  category: ClipCategory;
  emoji: string;
  label: string;
  badgeClass: string;
}

export const CATEGORY_META: Record<ClipCategory, CategoryMeta> = {
  Sports: {
    category: 'Sports',
    emoji: '⚽',
    label: 'SPORTS',
    badgeClass: 'sticker-emerald',
  },
  'Film & TV': {
    category: 'Film & TV',
    emoji: '🎬',
    label: 'FILM & TV',
    badgeClass: 'sticker-crimson',
  },
  Music: {
    category: 'Music',
    emoji: '🎵',
    label: 'MUSIC',
    badgeClass: 'sticker-violet',
  },
  'Viral & Memes': {
    category: 'Viral & Memes',
    emoji: '🔥',
    label: 'VIRAL & MEMES',
    badgeClass: 'sticker-gold',
  },
  'YouTube & Gaming': {
    category: 'YouTube & Gaming',
    emoji: '🎮',
    label: 'YOUTUBE & GAMING',
    badgeClass: 'sticker-cyan',
  },
  'General Knowledge': {
    category: 'General Knowledge',
    emoji: '🧠',
    label: 'GENERAL KNOWLEDGE',
    badgeClass: 'sticker-ink',
  },
};

export function getCategoryMeta(category: ClipCategory | undefined): CategoryMeta {
  if (category && CATEGORY_META[category]) {
    return CATEGORY_META[category];
  }
  return CATEGORY_META['General Knowledge'];
}
