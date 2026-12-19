import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { mergeTourMedia, normName, run } from '../../tools/fetch-tour-media.mjs';

const silent = { log: () => {}, warn: () => {} };
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const snapshotDir = (series: unknown[]) => {
  const d = mkdtempSync(join(tmpdir(), 'tm-'));
  dirs.push(d);
  writeFileSync(join(d, 'en.json'), JSON.stringify({ series, events: [] }));
  return d;
};
const feedFetch = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('mergeTourMedia', () => {
  const snap = [{ slug: 'tour-a', name: 'Tour A', hero_url: null, hero_video_url: 'https://youtube.com/watch?v=x' }, { slug: 'tour-b', name: 'Другой Тур!', hero_url: null }];
  it('matches by slug', () => {
    const { series, merged } = mergeTourMedia(snap, [{ slug: 'tour-a', name: 'x', gallery: ['https://a/1.jpg'], videos: [{ url: 'u' }], hero_url: 'https://a/1.jpg' }]);
    expect(merged).toBe(1);
    expect(series[0]).toMatchObject({ gallery: ['https://a/1.jpg'], hero_url: 'https://a/1.jpg', hero_video_url: 'https://youtube.com/watch?v=x' });
    expect(series[1]).toEqual(snap[1]);
  });
  it('matches by normalized name when the feed series has no slug', () => {
    expect(normName('Другой  Тур!')).toBe(normName('другой тур'));
    const { series, merged } = mergeTourMedia(snap, [{ name: 'другой тур', gallery: ['https://a/2.jpg'] }]);
    expect(merged).toBe(1);
    expect(series[1].gallery).toEqual(['https://a/2.jpg']);
  });
  it('does nothing for an empty or unrelated feed, and keeps a hero the snapshot already has', () => {
    expect(mergeTourMedia(snap, []).merged).toBe(0);
    expect(mergeTourMedia(snap, [{ slug: 'zzz', name: 'zzz', gallery: ['https://a/1.jpg'] }]).merged).toBe(0);
    const kept = mergeTourMedia([{ slug: 's', name: 's', hero_url: 'https://own/h.jpg' }], [{ slug: 's', hero_url: 'https://a/other.jpg' }]);
    expect(kept.series[0].hero_url).toBe('https://own/h.jpg');
    expect(kept.merged).toBe(0);
  });
});

describe('run', () => {
  it('writes the merged media from a stubbed feed', async () => {
    const dir = snapshotDir([{ slug: 'tour-a', name: 'Tour A', hero_url: null }]);
    const out = await run({ dir, env: { PUBLIC_FEED_TOKEN: 't' }, fetchImpl: feedFetch({ series: [{ slug: 'tour-a', gallery: ['https://a/1.jpg'] }] }), log: silent });
    expect(out.merged).toBe(1);
    expect(JSON.parse(readFileSync(join(dir, 'en.json'), 'utf8')).series[0].gallery).toEqual(['https://a/1.jpg']);
  });
  it('is harmless without a token, on an error, on an empty feed and on a network failure', async () => {
    const dir = snapshotDir([{ slug: 'tour-a', name: 'Tour A', hero_url: null }]);
    const before = readFileSync(join(dir, 'en.json'), 'utf8');
    expect((await run({ dir, env: {}, fetchImpl: feedFetch({}), log: silent })).skipped).toBe(true);
    await run({ dir, env: { PUBLIC_FEED_TOKEN: 't' }, fetchImpl: feedFetch({ error: 1 }, 500), log: silent });
    await run({ dir, env: { PUBLIC_FEED_TOKEN: 't' }, fetchImpl: feedFetch({ series: [] }), log: silent });
    await run({ dir, env: { PUBLIC_FEED_TOKEN: 't' }, fetchImpl: (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch, log: silent });
    expect(readFileSync(join(dir, 'en.json'), 'utf8')).toBe(before);
  });
});
