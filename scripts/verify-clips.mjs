import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIPS_PATH = path.resolve(__dirname, '..', 'data', 'clips.json');

const VALID_CATEGORIES = [
  'Sports',
  'Film & TV',
  'Music',
  'Viral & Memes',
  'YouTube & Gaming',
  'General Knowledge',
];

const VALID_TIERS = ['wide', 'medium', 'narrow'];
const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const CONCURRENCY = 6;

function validateSchema(clips) {
  const errors = [];
  const seenIds = new Set();
  const seenVideos = new Set();

  if (!Array.isArray(clips)) {
    return ['data/clips.json must be a JSON array'];
  }

  if (!clips.length) errors.push("Clip pack is empty");
  clips.forEach((clip, idx) => {
    const label = `Clip #${idx + 1} (${clip?.id ?? 'unknown'})`;
    if (!clip || typeof clip !== 'object') {
      errors.push(`${label}: entry is not an object`);
      return;
    }

    if (typeof clip.id !== 'string' || !clip.id.trim()) {
      errors.push(`${label}: missing or empty id`);
    } else if (seenIds.has(clip.id)) {
      errors.push(`${label}: duplicate id "${clip.id}"`);
    } else {
      seenIds.add(clip.id);
    }

    if (typeof clip.title !== 'string' || !clip.title.trim()) {
      errors.push(`${label}: missing or empty title`);
    }

    if (typeof clip.youtubeId !== 'string' || !YOUTUBE_ID_RE.test(clip.youtubeId)) {
      errors.push(`${label}: invalid youtubeId "${clip.youtubeId}" (must be 11 valid chars)`);
    }

    if (seenVideos.has(clip.youtubeId)) errors.push(`${label}: duplicate YouTube video ${clip.youtubeId}`);
    seenVideos.add(clip.youtubeId);
    if (Object.values(clip).some(value => typeof value === 'string' && /\/shorts\//i.test(value))) {
      errors.push(`${label}: Shorts URLs are not allowed`);
    }

    if (
      typeof clip.startSeconds !== 'number' ||
      typeof clip.endSeconds !== 'number' ||
      !Number.isFinite(clip.startSeconds) ||
      !Number.isFinite(clip.endSeconds) ||
      clip.startSeconds < 0 ||
      clip.endSeconds - clip.startSeconds < 10 ||
      clip.endSeconds - clip.startSeconds > 20
    ) {
      errors.push(
        `${label}: invalid timestamps startSeconds=${clip.startSeconds}, endSeconds=${clip.endSeconds}`
      );
    }

    if (typeof clip.prompt !== 'string' || !clip.prompt.trim()) {
      errors.push(`${label}: missing or empty prompt`);
    }

    if (!VALID_CATEGORIES.includes(clip.category)) {
      errors.push(`${label}: invalid category "${clip.category}"`);
    }

    if (!VALID_TIERS.includes(clip.tier)) {
      errors.push(`${label}: invalid tier "${clip.tier}"`);
    }

    if (!Array.isArray(clip.validAnswers) || clip.validAnswers.length < 3) {
      errors.push(
        `${label}: validAnswers must have at least 3 entries (found ${
          Array.isArray(clip.validAnswers) ? clip.validAnswers.length : 0
        })`
      );
    } else {
      const bounds = { wide: [8, 12], medium: [5, 7], narrow: [3, 4] }[clip.tier];
      const count = new Set(clip.validAnswers.map(a => a?.canonical?.toString().trim().toLowerCase())).size;
      if (bounds && (count < bounds[0] || count > bounds[1] || count !== clip.validAnswers.length)) {
        errors.push(`${label}: expected ${bounds.join('–')} distinct answers for ${clip.tier}`);
      }
      clip.validAnswers.forEach((entry, aIdx) => {
        if (!entry || typeof entry.canonical !== 'string' || !entry.canonical.trim()) {
          errors.push(`${label}: validAnswers[${aIdx}] missing canonical`);
        }
        if (!Array.isArray(entry?.aliases) || entry.aliases.some(a => typeof a !== "string" || !a.trim() || a !== a.toLowerCase())) {
          errors.push(`${label}: validAnswers[${aIdx}] aliases must be an array of lowercase terms`);
        }
      });
    }
  });

  return errors;
}

async function checkYouTubeOEmbed(youtubeId, attempt = 1) {
  const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${youtubeId}`
  )}&format=json`;

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'AvoidTheKillerClipVerifier/1.0',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (res.status === 200) {
      const data = await res.json();
      if (!(Number(data.width) > Number(data.height) && Number(data.height) > 0)) {
        return { ok: false, status: 200, reason: `non-landscape embed ${data.width}x${data.height}` };
      }
      return { ok: true, status: 200, title: data?.title ?? '' };
    }

    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 600 * attempt));
      return checkYouTubeOEmbed(youtubeId, attempt + 1);
    }

    const reason =
      res.status === 401 || res.status === 403
        ? 'embedding disabled or private'
        : res.status === 404
          ? 'video not found / deleted'
          : `HTTP ${res.status}`;

    return { ok: false, status: res.status, reason };
  } catch (err) {
    if (attempt < 3) {
      await new Promise((r) => setTimeout(r, 600 * attempt));
      return checkYouTubeOEmbed(youtubeId, attempt + 1);
    }
    return { ok: false, status: 0, reason: err?.message ?? 'network error' };
  }
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Map();
  let index = 0;

  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = index++;
      const item = items[current];
      results.set(item, await worker(item));
    }
  });

  await Promise.all(runners);
  return results;
}

function printSummaryTable(clips) {
  const byCategory = {};
  for (const cat of VALID_CATEGORIES) {
    byCategory[cat] = { wide: 0, medium: 0, narrow: 0, total: 0 };
  }
  const totals = { wide: 0, medium: 0, narrow: 0, total: 0 };

  for (const clip of clips) {
    if (!clip || !Object.hasOwn(byCategory, clip.category)) continue;
    if (VALID_TIERS.includes(clip.tier)) {
      byCategory[clip.category][clip.tier] += 1;
      totals[clip.tier] += 1;
    }
    byCategory[clip.category].total += 1;
    totals.total += 1;
  }

  console.log('\nClip Pack Summary (Category × Tier)');
  console.log('─────────────────────────────────────────────────────────────');
  console.log(
    `${'Category'.padEnd(20)} | ${'Wide'.padStart(5)} | ${'Med'.padStart(5)} | ${'Narrow'.padStart(
      6
    )} | ${'Total'.padStart(5)}`
  );
  console.log('─────────────────────────────────────────────────────────────');
  for (const cat of VALID_CATEGORIES) {
    const row = byCategory[cat];
    console.log(
      `${cat.padEnd(20)} | ${String(row.wide).padStart(5)} | ${String(row.medium).padStart(
        5
      )} | ${String(row.narrow).padStart(6)} | ${String(row.total).padStart(5)}`
    );
  }
  console.log('─────────────────────────────────────────────────────────────');
  console.log(
    `${'TOTAL'.padEnd(20)} | ${String(totals.wide).padStart(5)} | ${String(totals.medium).padStart(
      5
    )} | ${String(totals.narrow).padStart(6)} | ${String(totals.total).padStart(5)}`
  );
  console.log('─────────────────────────────────────────────────────────────');
}

async function main() {
  console.log(`Loading ${CLIPS_PATH}...`);
  const raw = fs.readFileSync(CLIPS_PATH, 'utf-8');
  const clips = JSON.parse(raw);

  const schemaErrors = validateSchema(clips);
  printSummaryTable(Array.isArray(clips) ? clips : []);

  const uniqueVideoIds = Array.from(
    new Set(
      (Array.isArray(clips) ? clips : [])
        .map((c) => c?.youtubeId)
        .filter((id) => typeof id === 'string' && YOUTUBE_ID_RE.test(id))
    )
  );

  console.log(
    `\nChecking ${uniqueVideoIds.length} unique YouTube video IDs via oEmbed (concurrency=${CONCURRENCY})...`
  );
  const oembedResults = await runWithConcurrency(uniqueVideoIds, CONCURRENCY, checkYouTubeOEmbed);

  const embedErrors = [];
  for (const clip of Array.isArray(clips) ? clips : []) {
    if (!YOUTUBE_ID_RE.test(clip?.youtubeId ?? '')) continue;
    const res = oembedResults.get(clip.youtubeId);
    if (!res?.ok) {
      embedErrors.push(
        `Clip "${clip.id}" (${clip.title}) [${clip.youtubeId}]: oEmbed failed — ${res?.reason ?? 'unknown'}`
      );
    }
  }

  if (schemaErrors.length > 0) {
    console.error(`\n❌ Schema errors (${schemaErrors.length}):`);
    for (const err of schemaErrors) console.error(`  - ${err}`);
  }

  if (embedErrors.length > 0) {
    console.error(`\n❌ YouTube oEmbed failures (${embedErrors.length}):`);
    for (const err of embedErrors) console.error(`  - ${err}`);
  }

  const totalErrors = schemaErrors.length + embedErrors.length;
  if (totalErrors > 0) {
    console.error(`\nVerification FAILED with ${totalErrors} error(s).`);
    process.exit(1);
  }

  console.log(
    `\n✅ All ${clips.length} clips (${uniqueVideoIds.length} unique videos) passed schema & live YouTube oEmbed checks!`
  );
}

main().catch((err) => {
  console.error('Fatal error in verify-clips:', err);
  process.exit(1);
});
