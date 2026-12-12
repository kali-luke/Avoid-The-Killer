import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  Plus,
  Trash2,
  Save,
  Download,
  Upload,
  FlaskConical,
  Tv,
  RotateCcw,
  ArrowRight,
  Sparkles,
  Film,
} from 'lucide-react';
import { ALL_CLIP_CATEGORIES } from '../../shared/types';
import type { ClipCategory, ClipDefinition, ClipTier, ValidAnswerEntry } from '../../shared/types';
import { resolveAnswer } from '../../shared/matching';
import { getCategoryMeta } from '../lib/categories';
import { YouTubeClipPlayer, type YouTubeClipPlayerHandle } from '../components/YouTubeClipPlayer';

interface ClipEditorPageProps {
  onNavigate: (path: string) => void;
}

interface DraftAnswerRow {
  canonical: string;
  aliasesText: string;
}

type CategoryFilter = 'ALL' | ClipCategory;

const NON_PLURAL_WORDS = new Set([
  'red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'black', 'white',
  'brown', 'grey', 'gray', 'gold', 'silver', 'tan', 'beige', 'cyan', 'violet',
  'water', 'snow', 'ice', 'grass', 'sand', 'dirt', 'sky', 'fire', 'mud', 'rain',
  'music', 'wood', 'metal', 'glass', 'hair', 'fur', 'dust', 'smoke', 'fog', 'space',
]);

function parseYouTubeIdClient(input: string): string | null {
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
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    const shortsMatch = trimmed.match(/shorts\/([a-zA-Z0-9_-]{11})/);
    if (shortsMatch) return shortsMatch[1];
    return null;
  }
  return null;
}

function generateSmartAliases(canonical: string): string {
  const lower = canonical.trim().toLowerCase();
  if (!lower) return '';
  const aliases = new Set<string>([lower]);

  // Add singular/plural variant for single nouns (skip colours & uncountable words)
  if (!lower.includes(' ') && lower.length >= 3 && !NON_PLURAL_WORDS.has(lower)) {
    if (lower.endsWith('ies') && lower.length > 4) {
      aliases.add(`${lower.slice(0, -3)}y`);
    } else if (lower.endsWith('es') && /(ches|shes|xes|zes|ses)$/.test(lower)) {
      aliases.add(lower.slice(0, -2));
    } else if (lower.endsWith('s') && !lower.endsWith('ss')) {
      aliases.add(lower.slice(0, -1));
    } else if (lower.endsWith('y') && !/[aeiou]y$/.test(lower)) {
      aliases.add(`${lower.slice(0, -1)}ies`);
    } else if (/(ch|sh|x|z|s)$/.test(lower)) {
      aliases.add(`${lower}es`);
    } else {
      aliases.add(`${lower}s`);
    }
  }

  return Array.from(aliases).join(', ');
}

export function ClipEditorPage({ onNavigate }: ClipEditorPageProps) {
  const [clips, setClips] = useState<ClipDefinition[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [youtubeInput, setYoutubeInput] = useState('');
  const [startSeconds, setStartSeconds] = useState(0);
  const [endSeconds, setEndSeconds] = useState(15);
  const [prompt, setPrompt] = useState('');
  const [hint, setHint] = useState('');
  const [category, setCategory] = useState<ClipCategory>('Viral & Memes');
  const [tier, setTier] = useState<ClipTier>('wide');
  const [answerRows, setAnswerRows] = useState<DraftAnswerRow[]>([
    { canonical: '', aliasesText: '' },
  ]);

  // Rapid curation state
  const [quickAnswersInput, setQuickAnswersInput] = useState('');
  const [testInput, setTestInput] = useState('');
  const previewPlayerRef = useRef<YouTubeClipPlayerHandle | null>(null);

  const loadClips = async (): Promise<ClipDefinition[]> => {
    try {
      const res = await fetch('/api/clips');
      const data = (await res.json()) as ClipDefinition[];
      setClips(data);
      if (!selectedId && data.length > 0) {
        selectClip(data[0]);
      }
      return data;
    } catch {
      setErrorMsg('Failed to load clip pack from server.');
      return [];
    }
  };

  useEffect(() => {
    loadClips();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredClips = useMemo(() => {
    if (categoryFilter === 'ALL') return clips;
    return clips.filter((c) => c.category === categoryFilter);
  }, [clips, categoryFilter]);

  const currentFilteredIndex = useMemo(() => {
    if (!selectedId) return -1;
    return filteredClips.findIndex((c) => c.id === selectedId);
  }, [filteredClips, selectedId]);

  const selectClip = (clip: ClipDefinition) => {
    setSelectedId(clip.id);
    setTitle(clip.title);
    setYoutubeInput(clip.youtubeId);
    setStartSeconds(clip.startSeconds);
    setEndSeconds(clip.endSeconds);
    setPrompt(clip.prompt);
    setHint(clip.hint ?? '');
    setCategory(clip.category ?? 'General Knowledge');
    setTier(clip.tier);
    setAnswerRows(
      clip.validAnswers.length > 0
        ? clip.validAnswers.map((v) => ({
            canonical: v.canonical,
            aliasesText: v.aliases.join(', '),
          }))
        : [{ canonical: '', aliasesText: '' }]
    );
    setQuickAnswersInput('');
    setErrorMsg(null);
    setStatusMsg(null);
  };

  const startNewClip = () => {
    setSelectedId(null);
    setTitle('');
    setYoutubeInput('');
    setStartSeconds(0);
    setEndSeconds(15);
    setPrompt('');
    setHint('');
    setCategory(categoryFilter === 'ALL' ? 'Viral & Memes' : categoryFilter);
    setTier('medium');
    setAnswerRows([{ canonical: '', aliasesText: '' }]);
    setQuickAnswersInput('');
    setErrorMsg(null);
    setStatusMsg(null);
  };

  const handleYouTubeInputChange = (raw: string) => {
    const extracted = parseYouTubeIdClient(raw);
    if (extracted && raw.trim() !== extracted) {
      setYoutubeInput(extracted);
      setStatusMsg(`Extracted YouTube ID: ${extracted}`);
    } else {
      setYoutubeInput(raw);
    }
  };

  const handleQuickAddAnswers = () => {
    const parts = quickAnswersInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    setAnswerRows((prev) => {
      const existingNonEmpty = prev.filter((r) => r.canonical.trim().length > 0);
      const seenLower = new Set(existingNonEmpty.map((r) => r.canonical.trim().toLowerCase()));
      const additions: DraftAnswerRow[] = [];

      for (const part of parts) {
        const key = part.toLowerCase();
        if (seenLower.has(key)) continue;
        seenLower.add(key);
        const formatted = part.charAt(0).toUpperCase() + part.slice(1);
        additions.push({
          canonical: formatted,
          aliasesText: generateSmartAliases(formatted),
        });
      }

      if (additions.length === 0) return prev;
      return [...existingNonEmpty, ...additions];
    });
    setQuickAnswersInput('');
  };

  const handleQuickAnswersKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleQuickAddAnswers();
    }
  };

  const handleNextClip = () => {
    if (filteredClips.length === 0) return;
    if (currentFilteredIndex < 0) {
      selectClip(filteredClips[0]);
      return;
    }
    const nextIdx = (currentFilteredIndex + 1) % filteredClips.length;
    selectClip(filteredClips[nextIdx]);
  };

  const validAnswersPreview: ValidAnswerEntry[] = useMemo(
    () =>
      answerRows
        .map((r) => ({
          canonical: r.canonical.trim(),
          aliases: r.aliasesText
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean),
        }))
        .filter((e) => e.canonical.length > 0),
    [answerRows]
  );

  const testResult = useMemo(() => {
    if (!testInput.trim()) return null;
    return resolveAnswer(testInput, validAnswersPreview);
  }, [testInput, validAnswersPreview]);

  const parsedYtId = parseYouTubeIdClient(youtubeInput);
  const answerCount = validAnswersPreview.length;
  const meetsNPlusOne = answerCount >= 3;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    const payload = {
      title,
      youtubeId: parsedYtId ?? youtubeInput,
      startSeconds: Number(startSeconds),
      endSeconds: Number(endSeconds),
      prompt,
      hint,
      category,
      tier,
      validAnswers: validAnswersPreview,
    };

    try {
      const url = selectedId ? `/api/clips/${encodeURIComponent(selectedId)}` : '/api/clips';
      const method = selectedId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed to save clip.');
        return;
      }
      await loadClips();
      selectClip(data as ClipDefinition);
      setStatusMsg(selectedId ? 'Saved changes to data/clips.json' : 'Added new clip to data/clips.json');
    } catch {
      setErrorMsg('Network error saving clip.');
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this clip from the pack?')) return;
    try {
      const res = await fetch(`/api/clips/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        const nextAll = clips.filter((c) => c.id !== id);
        const nextFiltered =
          categoryFilter === 'ALL' ? nextAll : nextAll.filter((c) => c.category === categoryFilter);
        setClips(nextAll);
        if (selectedId === id) {
          const target =
            nextFiltered[Math.min(Math.max(currentFilteredIndex, 0), nextFiltered.length - 1)] ??
            nextAll[0];
          if (target) selectClip(target);
          else startNewClip();
        }
        setStatusMsg('Clip removed.');
      }
    } catch {
      setErrorMsg('Failed to delete clip.');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(clips, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'avoid-the-killer-clips.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch('/api/clips/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Import failed.');
        return;
      }
      setClips(data);
      if (data[0]) selectClip(data[0]);
      setStatusMsg(`Imported ${data.length} clips!`);
    } catch {
      setErrorMsg('Invalid JSON file.');
    }
  };

  return (
    <div className="stage-wrap stage-cobalt">
      <div className="tv-shell">
        <header className="tv-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
            <div
              className="display-title"
              style={{
                fontSize: '2.2rem',
                color: 'var(--gold-deep)',
                WebkitTextStroke: '1.2px var(--ink)',
                textShadow: '2px 2px 0 var(--ink)',
                lineHeight: 0.9,
              }}
            >
              CLIP PACK STUDIO
            </div>
            <span className="sticker-badge sticker-ink">{clips.length} CLIPS IN PACK</span>
          </div>

          <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
            <button type="button" className="game-btn game-btn-cream game-btn-sm" onClick={handleExportJson}>
              <Download size={15} /> Export JSON
            </button>
            <label className="game-btn game-btn-cream game-btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={15} /> Import JSON
              <input
                type="file"
                accept="application/json"
                style={{ display: 'none' }}
                onChange={(e) => handleImportJson(e.target.files?.[0] ?? null)}
              />
            </label>
            <button type="button" className="game-btn game-btn-crimson game-btn-sm" onClick={() => onNavigate('/tv')}>
              <Tv size={15} /> Host Game
            </button>
            <button type="button" className="game-btn game-btn-cream game-btn-sm" onClick={() => onNavigate('/')}>
              <Home size={15} /> Home
            </button>
          </div>
        </header>

        <div className="editor-grid">
          {/* Left: Clip List + Compact Category Filter */}
          <div
            className="game-card"
            style={{
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
              maxHeight: 'calc(100vh - 135px)',
              overflowY: 'auto',
            }}
          >
            <button type="button" className="game-btn game-btn-cyan game-btn-sm" onClick={startNewClip} style={{ width: '100%' }}>
              <Plus size={16} /> New YouTube Short / Clip
            </button>

            {/* Compact Category Filter Pills */}
            <div className="editor-filter-pills">
              <button
                type="button"
                className={`editor-filter-pill${categoryFilter === 'ALL' ? ' editor-filter-pill-active' : ''}`}
                onClick={() => setCategoryFilter('ALL')}
              >
                All ({clips.length})
              </button>
              {ALL_CLIP_CATEGORIES.map((cat) => {
                const meta = getCategoryMeta(cat);
                const count = clips.filter((c) => c.category === cat).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    className={`editor-filter-pill${categoryFilter === cat ? ' editor-filter-pill-active' : ''}`}
                    onClick={() => setCategoryFilter(cat)}
                  >
                    {meta.emoji} {cat} ({count})
                  </button>
                );
              })}
            </div>

            {filteredClips.length === 0 ? (
              <div
                style={{
                  padding: '1.2rem 0.9rem',
                  textAlign: 'center',
                  color: 'var(--ink-muted)',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                }}
              >
                No clips in this category yet. Click &ldquo;New YouTube Short / Clip&rdquo; to add one!
              </div>
            ) : (
              filteredClips.map((c) => {
                const active = c.id === selectedId;
                const catMeta = getCategoryMeta(c.category);
                return (
                  <div
                    key={c.id}
                    onClick={() => selectClip(c)}
                    style={{
                      padding: '0.75rem 0.85rem',
                      borderRadius: 15,
                      cursor: 'pointer',
                      background: active ? '#fef9c3' : '#ffffff',
                      border: '3px solid var(--ink)',
                      boxShadow: active ? '0 4px 0 var(--ink)' : '0 2px 0 var(--ink)',
                      transform: active ? 'translateY(-1px)' : 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.32rem',
                      transition: 'transform 0.12s ease, background 0.12s ease',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                        <span
                          className={`sticker-badge ${
                            c.tier === 'narrow'
                              ? 'sticker-crimson'
                              : c.tier === 'medium'
                                ? 'sticker-gold'
                                : 'sticker-cyan'
                          }`}
                          style={{ fontSize: '0.62rem', padding: '0.14rem 0.48rem' }}
                        >
                          {c.tier}
                        </span>
                        <span
                          className={`sticker-badge ${catMeta.badgeClass}`}
                          style={{ fontSize: '0.6rem', padding: '0.14rem 0.46rem' }}
                        >
                          {catMeta.emoji} {c.category}
                        </span>
                      </div>
                      <span className="mono" style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                        {c.startSeconds}s–{c.endSeconds}s • {c.validAnswers.length} ans
                      </span>
                    </div>
                    <div className="heading" style={{ fontSize: '0.94rem', color: 'var(--ink)' }}>
                      {c.title}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', fontWeight: 500 }}>
                      {c.prompt}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Right: Side-by-Side Rapid Curation Form + Always-Visible 9:16 Live Preview */}
          <form onSubmit={handleSave} className="game-card" style={{ padding: '1.35rem 1.45rem' }}>
            {/* Editor Header Bar with Audit Controls */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginBottom: '1rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <h2 className="display-title" style={{ margin: 0, fontSize: '2.05rem' }}>
                  {selectedId ? 'AUDIT & EDIT CLIP' : 'ADD NEW SHORT / CLIP'}
                </h2>
                {selectedId && currentFilteredIndex >= 0 && (
                  <span className="sticker-badge sticker-cream mono" style={{ fontSize: '0.74rem' }}>
                    {currentFilteredIndex + 1} / {filteredClips.length}
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {filteredClips.length > 1 && (
                  <button
                    type="button"
                    className="game-btn game-btn-gold game-btn-sm"
                    onClick={handleNextClip}
                    title="Jump to next clip in list"
                  >
                    Next Clip <ArrowRight size={15} />
                  </button>
                )}
                {selectedId && (
                  <button
                    type="button"
                    className="game-btn game-btn-cream game-btn-sm"
                    onClick={() => handleDelete(selectedId)}
                    style={{ color: 'var(--crimson-deep)' }}
                  >
                    <Trash2 size={15} /> Delete
                  </button>
                )}
                <button type="submit" className="game-btn game-btn-emerald game-btn-sm">
                  <Save size={15} /> Save Clip
                </button>
              </div>
            </div>

            {statusMsg && (
              <div
                className="sticker-badge sticker-emerald"
                style={{ whiteSpace: 'normal', padding: '0.5rem 0.85rem', marginBottom: '0.9rem' }}
              >
                ✓ {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div
                className="sticker-badge sticker-crimson"
                style={{ whiteSpace: 'normal', padding: '0.5rem 0.85rem', marginBottom: '0.9rem' }}
              >
                ⚠ {errorMsg}
              </div>
            )}

            {/* Side-by-Side Workspace: Left Form Fields | Right Live 9:16 Shorts Preview */}
            <div className="editor-workspace">
              {/* Left Column: All Form Controls */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minWidth: 0 }}>
                {/* Row 1: YouTube URL/ID + Start/End Timestamps */}
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 0.85fr 0.85fr', gap: '0.75rem', alignItems: 'end' }}>
                  <div>
                    <label className="heading" style={{ display: 'block', fontSize: '0.76rem', color: 'var(--ink)', marginBottom: '0.32rem' }}>
                      YOUTUBE SHORTS URL OR VIDEO ID
                    </label>
                    <input
                      className="game-input mono"
                      style={{ padding: '0.68rem 0.9rem', fontSize: '0.94rem' }}
                      value={youtubeInput}
                      onChange={(e) => handleYouTubeInputChange(e.target.value)}
                      placeholder="Paste youtube.com/shorts/... or ID"
                      required
                    />
                  </div>

                  <div>
                    <label className="heading" style={{ display: 'block', fontSize: '0.76rem', color: 'var(--ink)', marginBottom: '0.32rem' }}>
                      START (S)
                    </label>
                    <input
                      type="number"
                      min={0}
                      className="game-input mono"
                      style={{ padding: '0.68rem 0.8rem', fontSize: '0.94rem' }}
                      value={startSeconds}
                      onChange={(e) => setStartSeconds(Number(e.target.value))}
                      required
                    />
                  </div>

                  <div>
                    <label className="heading" style={{ display: 'block', fontSize: '0.76rem', color: 'var(--ink)', marginBottom: '0.32rem' }}>
                      END (S)
                    </label>
                    <input
                      type="number"
                      min={1}
                      className="game-input mono"
                      style={{ padding: '0.68rem 0.8rem', fontSize: '0.94rem' }}
                      value={endSeconds}
                      onChange={(e) => setEndSeconds(Number(e.target.value))}
                      required
                    />
                  </div>
                </div>

                {/* Row 2: Title, Category, Tier */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label className="heading" style={{ display: 'block', fontSize: '0.76rem', color: 'var(--ink)', marginBottom: '0.32rem' }}>
                      CLIP TITLE
                    </label>
                    <input
                      className="game-input"
                      style={{ padding: '0.68rem 0.9rem', fontSize: '0.94rem' }}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Me at the zoo"
                      required
                    />
                  </div>

                  <div>
                    <label className="heading" style={{ display: 'block', fontSize: '0.76rem', color: 'var(--ink)', marginBottom: '0.32rem' }}>
                      CATEGORY
                    </label>
                    <select
                      className="game-input"
                      style={{ padding: '0.68rem 0.75rem', fontSize: '0.9rem' }}
                      value={category}
                      onChange={(e) => setCategory(e.target.value as ClipCategory)}
                    >
                      {ALL_CLIP_CATEGORIES.map((cat) => {
                        const meta = getCategoryMeta(cat);
                        return (
                          <option key={cat} value={cat}>
                            {meta.emoji} {cat}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <label className="heading" style={{ display: 'block', fontSize: '0.76rem', color: 'var(--ink)', marginBottom: '0.32rem' }}>
                      ROUND TIER
                    </label>
                    <select
                      className="game-input"
                      style={{ padding: '0.68rem 0.75rem', fontSize: '0.9rem' }}
                      value={tier}
                      onChange={(e) => setTier(e.target.value as ClipTier)}
                    >
                      <option value="wide">Wide (8+ ans)</option>
                      <option value="medium">Medium (5–7 ans)</option>
                      <option value="narrow">Narrow (3–4 ans)</option>
                    </select>
                  </div>
                </div>

                {/* Row 3: Topic / Prompt + Hint */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label className="heading" style={{ display: 'block', fontSize: '0.76rem', color: 'var(--ink)', marginBottom: '0.32rem' }}>
                      VISUAL TOPIC SHOWN ON TV
                    </label>
                    <input
                      className="game-input"
                      style={{ padding: '0.68rem 0.9rem', fontSize: '0.95rem' }}
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="e.g. Name something visible on screen in this clip"
                      required
                    />
                  </div>
                  <div>
                    <label className="heading" style={{ display: 'block', fontSize: '0.76rem', color: 'var(--ink)', marginBottom: '0.32rem' }}>
                      OPTIONAL HINT
                    </label>
                    <input
                      className="game-input"
                      style={{ padding: '0.68rem 0.9rem', fontSize: '0.92rem' }}
                      value={hint}
                      onChange={(e) => setHint(e.target.value)}
                      placeholder="e.g. Watch the background!"
                    />
                  </div>
                </div>

                {/* Row 4: Quick Add Answers + Live N+1 Counter Badge */}
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '0.55rem',
                      gap: '0.5rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                      <label className="heading" style={{ fontSize: '0.8rem', color: 'var(--ink)' }}>
                        VALID ANSWERS &amp; ALIASES
                      </label>
                      <span
                        className={`sticker-badge ${meetsNPlusOne ? 'sticker-emerald' : 'sticker-crimson'}`}
                        style={{ fontSize: '0.7rem', padding: '0.22rem 0.65rem' }}
                      >
                        {meetsNPlusOne
                          ? `✓ ${answerCount} answers — Valid for up to ${answerCount - 1} players`
                          : `⚠ ${answerCount} answer${answerCount === 1 ? '' : 's'} — Needs 3+ answers`}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="game-btn game-btn-cream game-btn-sm"
                      style={{ padding: '0.34rem 0.7rem', fontSize: '0.76rem' }}
                      onClick={() => setAnswerRows([...answerRows, { canonical: '', aliasesText: '' }])}
                    >
                      <Plus size={13} /> Add Blank Row
                    </button>
                  </div>

                  {/* Quick Add Comma-Separated Bar */}
                  <div
                    style={{
                      display: 'flex',
                      gap: '0.5rem',
                      marginBottom: '0.75rem',
                      padding: '0.65rem 0.75rem',
                      borderRadius: 14,
                      background: '#fefce8',
                      border: '2.5px solid var(--ink)',
                      boxShadow: '0 3px 0 var(--ink)',
                    }}
                  >
                    <input
                      type="text"
                      className="game-input"
                      style={{ flex: 1, padding: '0.5rem 0.8rem', fontSize: '0.9rem' }}
                      value={quickAnswersInput}
                      onChange={(e) => setQuickAnswersInput(e.target.value)}
                      onKeyDown={handleQuickAnswersKeyDown}
                      placeholder="Quick Add Answers: Red, Blue, Yellow, Green, Black (press Enter)"
                    />
                    <button
                      type="button"
                      className="game-btn game-btn-gold game-btn-sm"
                      onClick={handleQuickAddAnswers}
                      disabled={!quickAnswersInput.trim()}
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      <Sparkles size={14} /> + Add All
                    </button>
                  </div>

                  {/* Canonical + Aliases Table */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: 280, overflowY: 'auto', paddingRight: 2 }}>
                    {answerRows.map((row, idx) => (
                      <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1.8fr auto', gap: '0.45rem', alignItems: 'center' }}>
                        <input
                          className="game-input"
                          style={{ padding: '0.5rem 0.75rem', fontSize: '0.88rem' }}
                          value={row.canonical}
                          onChange={(e) => {
                            const next = [...answerRows];
                            next[idx] = { ...next[idx], canonical: e.target.value };
                            setAnswerRows(next);
                          }}
                          placeholder="Canonical (e.g. Elephant)"
                        />
                        <input
                          className="game-input"
                          style={{ padding: '0.5rem 0.75rem', fontSize: '0.88rem' }}
                          value={row.aliasesText}
                          onChange={(e) => {
                            const next = [...answerRows];
                            next[idx] = { ...next[idx], aliasesText: e.target.value };
                            setAnswerRows(next);
                          }}
                          placeholder="Comma-separated aliases (e.g. elephant, elephants, trunk)"
                        />
                        <button
                          type="button"
                          className="game-btn game-btn-cream game-btn-sm"
                          style={{ padding: '0.45rem 0.55rem' }}
                          onClick={() => setAnswerRows(answerRows.filter((_, i) => i !== idx))}
                          disabled={answerRows.length <= 1}
                          title="Remove answer row"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Matcher Sandbox */}
                <div
                  style={{
                    background: '#e0f2fe',
                    border: '3px solid var(--ink)',
                    boxShadow: '0 4px 0 var(--ink)',
                    borderRadius: 16,
                    padding: '0.75rem 0.95rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.7rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <div className="heading" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem', color: 'var(--ink)' }}>
                    <FlaskConical size={16} /> Test Match:
                  </div>
                  <input
                    className="game-input"
                    style={{ flex: 1, minWidth: 170, padding: '0.48rem 0.78rem', fontSize: '0.88rem' }}
                    value={testInput}
                    onChange={(e) => setTestInput(e.target.value)}
                    placeholder='Try a messy player answer (e.g. "elefant")...'
                  />
                  {testResult && (
                    <span className={`sticker-badge ${testResult.canonical ? 'sticker-emerald' : 'sticker-gold'}`} style={{ fontSize: '0.72rem' }}>
                      {testResult.canonical
                        ? `→ ${testResult.canonical}`
                        : `Unlisted ("${testResult.normalized}")`}
                    </span>
                  )}
                </div>
              </div>

              {/* Right Column: Always-Visible Live 9:16 YouTube Shorts Preview */}
              <div className="editor-preview-col">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    width: '100%',
                    gap: '0.5rem',
                  }}
                >
                  <span className="sticker-badge sticker-ink" style={{ fontSize: '0.7rem' }}>
                    LIVE 9:16 PREVIEW
                  </span>
                  {parsedYtId && endSeconds > startSeconds && (
                    <button
                      type="button"
                      className="game-btn game-btn-cream game-btn-sm"
                      style={{ padding: '0.28rem 0.65rem', fontSize: '0.74rem' }}
                      onClick={() => previewPlayerRef.current?.replay()}
                    >
                      <RotateCcw size={13} /> Replay
                    </button>
                  )}
                </div>

                {parsedYtId && endSeconds > startSeconds ? (
                  <div className="editor-preview-stage">
                    <YouTubeClipPlayer
                      ref={previewPlayerRef}
                      key={`${parsedYtId}-${startSeconds}-${endSeconds}`}
                      youtubeId={parsedYtId}
                      startSeconds={startSeconds}
                      endSeconds={endSeconds}
                      autoPlay={false}
                      aspectRatio="9/16"
                      hideFooterCard
                    />
                  </div>
                ) : (
                  <div className="editor-preview-empty">
                    <Film size={38} strokeWidth={2.2} />
                    <div className="heading" style={{ fontSize: '1rem', color: '#fffdf7' }}>
                      Paste a YouTube Shorts URL
                    </div>
                    <p style={{ margin: 0, fontSize: '0.8rem', color: 'rgba(255, 253, 247, 0.72)', lineHeight: 1.4 }}>
                      The live 9:16 preview loads automatically as soon as you paste any YouTube or Shorts link.
                    </p>
                  </div>
                )}

                {parsedYtId && (
                  <div className="mono" style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--ink-muted)', textAlign: 'center' }}>
                    ID: {parsedYtId} • {startSeconds}s–{endSeconds}s
                  </div>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
