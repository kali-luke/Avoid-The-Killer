import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_CLIP_CATEGORIES } from '../shared/types.js';
import type { ClipCategory, ClipDefinition, ClipTier, ValidAnswerEntry } from '../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Works both when run from tsx (server/) and compiled (dist-server/server/)
function resolveDataFile(): string {
  const candidates = [
    path.resolve(process.cwd(), 'data', 'clips.json'),
    path.resolve(__dirname, '..', 'data', 'clips.json'),
    path.resolve(__dirname, '..', '..', 'data', 'clips.json'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  try {
    const url = new URL(trimmed);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (url.hostname.includes('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed') && parts[1]) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function validateClip(raw: unknown): ClipDefinition {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Clip must be an object');
  }
  const obj = raw as Record<string, unknown>;

  const title = String(obj.title ?? '').trim();
  if (!title) throw new Error('Clip title is required');

  const youtubeRaw = String(obj.youtubeId ?? '').trim();
  const youtubeId = extractYouTubeId(youtubeRaw);
  if (!youtubeId) {
    throw new Error('Valid YouTube video URL or 11-character video ID is required');
  }

  const startSeconds = Math.max(0, Math.floor(Number(obj.startSeconds ?? 0)));
  const endSeconds = Math.floor(Number(obj.endSeconds ?? startSeconds + 15));
  if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || endSeconds <= startSeconds) {
    throw new Error('endSeconds must be greater than startSeconds');
  }

  const prompt = String(obj.prompt ?? '').trim();
  if (!prompt) throw new Error('Prompt is required');

  const categoryRaw = String(obj.category ?? '').trim();
  const matchedCategory = ALL_CLIP_CATEGORIES.find(
    (c) => c.toLowerCase() === categoryRaw.toLowerCase()
  );
  const category: ClipCategory = matchedCategory ?? 'General Knowledge';

  const tierRaw = String(obj.tier ?? 'wide').toLowerCase();
  const tier: ClipTier =
    tierRaw === 'narrow' || tierRaw === 'medium' || tierRaw === 'wide' ? tierRaw : 'wide';

  const validAnswersRaw = Array.isArray(obj.validAnswers) ? obj.validAnswers : [];
  const validAnswers: ValidAnswerEntry[] = validAnswersRaw
    .map((entry): ValidAnswerEntry | null => {
      if (typeof entry === 'string') {
        const canonical = entry.trim();
        return canonical ? { canonical, aliases: [] } : null;
      }
      if (!entry || typeof entry !== 'object') return null;
      const e = entry as Record<string, unknown>;
      const canonical = String(e.canonical ?? '').trim();
      if (!canonical) return null;
      const aliases = Array.isArray(e.aliases)
        ? e.aliases.map((a) => String(a).trim()).filter(Boolean)
        : [];
      return { canonical, aliases };
    })
    .filter((e): e is ValidAnswerEntry => e !== null);

  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}-${Date.now().toString(36)}`;

  const hint = typeof obj.hint === 'string' && obj.hint.trim() ? obj.hint.trim() : undefined;

  return {
    id,
    title,
    youtubeId,
    startSeconds,
    endSeconds,
    prompt,
    hint,
    category,
    tier,
    validAnswers,
  };
}

export class ClipStore {
  private filePath: string;
  private clips: ClipDefinition[] = [];

  constructor(customPath?: string) {
    this.filePath = customPath ?? resolveDataFile();
    this.reload();
  }

  reload(): ClipDefinition[] {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        throw new Error('clips.json must contain a JSON array');
      }
      this.clips = parsed.map((c) => validateClip(c));
    } catch (err) {
      console.error(`[ClipStore] Failed to read ${this.filePath}:`, err);
      this.clips = [];
    }
    return this.clips;
  }

  private persist(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.clips, null, 2) + '\n', 'utf-8');
  }

  list(): ClipDefinition[] {
    return this.clips.map((c) => ({
      ...c,
      validAnswers: c.validAnswers.map((v) => ({
        canonical: v.canonical,
        aliases: [...v.aliases],
      })),
    }));
  }

  add(input: unknown): ClipDefinition {
    const clip = validateClip(input);
    if (this.clips.some((c) => c.id === clip.id)) {
      clip.id = `${clip.id}-${Date.now().toString(36)}`;
    }
    this.clips.push(clip);
    this.persist();
    return clip;
  }

  update(id: string, input: unknown): ClipDefinition {
    const idx = this.clips.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error(`Clip not found: ${id}`);
    const updated = validateClip({ ...(input as Record<string, unknown>), id });
    this.clips[idx] = updated;
    this.persist();
    return updated;
  }

  remove(id: string): boolean {
    const before = this.clips.length;
    this.clips = this.clips.filter((c) => c.id !== id);
    if (this.clips.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  replaceAll(inputs: unknown[]): ClipDefinition[] {
    if (!Array.isArray(inputs) || inputs.length === 0) {
      throw new Error('Clip pack must contain at least one clip');
    }
    const validated = inputs.map((item) => validateClip(item));
    this.clips = validated;
    this.persist();
    return this.list();
  }
}
