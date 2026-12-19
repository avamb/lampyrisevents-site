// Adds the photos and videos of a tour from the platform feed to the series of data/snapshot/<lang>.json.
// Runs after build-snapshot (npm run prepare:data). The snapshot is the site's source of truth; the feed only ADDS
// gallery / videos / hero_url to a series that has none of them, so a build without a token, without network,
// with an empty feed or with a feed timeout leaves the snapshot as it is and exits 0.
//
// Matching of a snapshot tour with a feed series: by slug when the feed series has one, otherwise by normalized name
// (lower case, no accents, letters and digits only).
// Needs PUBLIC_FEED_TOKEN (and PUBLIC_ARENA_API, default https://api.arenasoldout.com). The token is never written anywhere.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TIMEOUT_MS = 10_000;

export const normName = (s) =>
  String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const hasList = (v) => Array.isArray(v) && v.length > 0;

/**
 * Returns { series, merged }: a copy of the snapshot series with media added, and the number of tours that got any.
 * Never removes anything; a field the snapshot already has is kept (hero_url is filled only when it is empty).
 */
export function mergeTourMedia(snapshotSeries, feedSeries) {
  const feed = Array.isArray(feedSeries) ? feedSeries.filter((f) => f && typeof f === 'object') : [];
  const bySlug = new Map(feed.filter((f) => f.slug).map((f) => [String(f.slug), f]));
  const byName = new Map(feed.filter((f) => f.name).map((f) => [normName(f.name), f]));
  let merged = 0;
  const series = (Array.isArray(snapshotSeries) ? snapshotSeries : []).map((s) => {
    const f = bySlug.get(String(s.slug)) ?? byName.get(normName(s.name));
    if (!f) return s;
    const next = { ...s };
    let touched = false;
    if (hasList(f.gallery) && !hasList(s.gallery)) { next.gallery = f.gallery; touched = true; }
    if (hasList(f.videos) && !hasList(s.videos)) { next.videos = f.videos; touched = true; }
    if (typeof f.hero_url === 'string' && f.hero_url && !s.hero_url) { next.hero_url = f.hero_url; touched = true; }
    if (touched) merged += 1;
    return next;
  });
  return { series, merged };
}

async function fetchSeries(base, token, lang, fetchImpl = fetch) {
  const url = `${base.replace(/\/+$/, '')}/v1/public/feeds/${encodeURIComponent(token)}/series?locale=${encodeURIComponent(lang)}`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`series feed answered ${res.status}`);
  const body = await res.json();
  return Array.isArray(body) ? body : Array.isArray(body?.series) ? body.series : [];
}

/** Whole job for one snapshot directory. Returns a summary; never throws on network or data problems. */
export async function run({ dir = join('data', 'snapshot'), env = process.env, fetchImpl = fetch, log = console } = {}) {
  const token = env.PUBLIC_FEED_TOKEN;
  if (!token) { log.warn('fetch-tour-media: no PUBLIC_FEED_TOKEN, tour media left as in the snapshot'); return { merged: 0, skipped: true }; }
  const base = env.PUBLIC_ARENA_API || 'https://api.arenasoldout.com';
  if (!existsSync(dir)) { log.warn(`fetch-tour-media: ${dir} not found`); return { merged: 0, skipped: true }; }
  const langs = readdirSync(dir).filter((f) => /^[a-z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2));
  let total = 0;
  for (const lang of langs) {
    try {
      const file = join(dir, `${lang}.json`);
      const snap = JSON.parse(readFileSync(file, 'utf8'));
      if (!Array.isArray(snap.series) || snap.series.length === 0) continue;
      const feed = await fetchSeries(base, token, lang, fetchImpl);
      if (feed.length === 0) { log.warn(`fetch-tour-media: ${lang}: the feed has no series`); continue; }
      const { series, merged } = mergeTourMedia(snap.series, feed);
      if (merged > 0) { writeFileSync(file, JSON.stringify({ ...snap, series }, null, 1) + '\n'); total += merged; }
      log.log(`fetch-tour-media: ${lang}: ${merged} tour(s) got media from the feed`);
    } catch (e) {
      log.warn(`fetch-tour-media: ${lang}: skipped (${e instanceof Error ? e.message : e})`);
    }
  }
  return { merged: total, skipped: false };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  run().then(() => process.exit(0), (e) => { console.warn('fetch-tour-media: failed, ignored:', e?.message ?? e); process.exit(0); });
}
