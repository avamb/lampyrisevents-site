import { describe, expect, it } from 'vitest';
import { safeEmbed, tourMedia, videoItem, youtubeEmbed } from './tour-media.ts';

describe('videoItem', () => {
  it('embeds an allowed player', () => {
    expect(videoItem({ url: 'https://vimeo.com/1', embed_url: 'https://player.vimeo.com/video/1', kind: 'vimeo' })).toMatchObject({ type: 'embed', src: 'https://player.vimeo.com/video/1' });
    expect(videoItem({ url: 'https://rutube.ru/video/abc/', embed_url: 'https://rutube.ru/play/embed/abc', kind: 'rutube' })?.type).toBe('embed');
  });
  it('moves youtube.com/embed to the no-cookie host', () => {
    expect(safeEmbed('https://www.youtube.com/embed/abcdefghijk')).toBe('https://www.youtube-nocookie.com/embed/abcdefghijk');
  });
  it('rejects an embed host that the CSP does not allow', () => {
    expect(safeEmbed('https://evil.example/embed/1')).toBe('');
    expect(safeEmbed('http://player.vimeo.com/video/1')).toBe('');
    expect(videoItem({ url: 'https://evil.example/v', embed_url: 'https://evil.example/e', kind: 'link' })).toMatchObject({ type: 'link' });
  });
  it('plays an mp4 in a <video>', () => {
    expect(videoItem({ url: 'https://api.example.com/v1/media-files/1.mp4?sig=x', embed_url: null, kind: 'link' })).toMatchObject({ type: 'file' });
  });
  it('derives a YouTube embed from a page address', () => {
    expect(youtubeEmbed('https://www.youtube.com/watch?v=abcdefghijk')).toBe('https://www.youtube-nocookie.com/embed/abcdefghijk');
    expect(youtubeEmbed('https://youtu.be/abcdefghijk')).toBe('https://www.youtube-nocookie.com/embed/abcdefghijk');
    expect(youtubeEmbed('https://www.youtube.com/channel/foo')).toBe('');
  });
  it('keeps a plain link and skips an empty or broken entry', () => {
    expect(videoItem({ url: 'https://example.com/film', embed_url: null, kind: 'link' })).toMatchObject({ type: 'link', url: 'https://example.com/film' });
    expect(videoItem({ url: '', embed_url: null })).toBeNull();
    expect(videoItem(null)).toBeNull();
    expect(videoItem({ url: 'javascript:alert(1)' })).toBeNull();
  });
});

describe('tourMedia', () => {
  it('returns nothing for a series without media', () => {
    expect(tourMedia({ hero_url: null, hero_video_url: null })).toEqual({ photos: [], videos: [], heroImage: '', heroVideoFile: '' });
  });
  it('collects photos (strings or objects), dropping empty and duplicate ones', () => {
    const m = tourMedia({ gallery: ['https://a/1.jpg', { url: 'https://a/2.jpg', caption: 'Two' }, '', null, 'https://a/1.jpg', 'http://insecure/3.jpg'] }, 'Tour');
    expect(m.photos).toEqual([{ url: 'https://a/1.jpg', alt: 'Tour' }, { url: 'https://a/2.jpg', alt: 'Two' }]);
  });
  it('a YouTube page in hero_video_url is a video block, not a <video> source', () => {
    const m = tourMedia({ hero_url: 'https://a/h.jpg', hero_video_url: 'https://www.youtube.com/watch?v=abcdefghijk' });
    expect(m.heroVideoFile).toBe('');
    expect(m.heroImage).toBe('https://a/h.jpg');
    expect(m.videos).toHaveLength(1);
    expect(m.videos[0].type).toBe('embed');
  });
  it('a real mp4 in hero_video_url keeps playing in the hero', () => {
    const m = tourMedia({ hero_video_url: 'https://a/hero.mp4' });
    expect(m.heroVideoFile).toBe('https://a/hero.mp4');
    expect(m.videos).toEqual([]);
  });
  it('does not repeat the hero video in the video list', () => {
    const m = tourMedia({ hero_video_url: 'https://youtu.be/abcdefghijk', videos: [{ url: 'https://www.youtube.com/watch?v=abcdefghijk', embed_url: 'https://www.youtube-nocookie.com/embed/abcdefghijk', kind: 'youtube' }] });
    expect(m.videos).toHaveLength(1);
  });
});
