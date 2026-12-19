/**
 * Media of a tour page, chosen from the series the feed (or the snapshot) gives. Pure functions, no I/O.
 *
 * A series may carry: gallery (photo urls, or objects with a url), videos [{ url, embed_url, kind }] and
 * hero_url / hero_video_url. Every value is optional and checked: an unknown shape is skipped, never thrown on.
 */

export type VideoItem =
  | { type: 'embed'; src: string; url: string; kind: string }
  | { type: 'file'; src: string; url: string; kind: 'file' }
  | { type: 'link'; src: string; url: string; kind: string };

export interface Photo { url: string; alt: string }

export interface TourMedia {
  photos: Photo[];
  videos: VideoItem[];
  /** Photo for the wide hero, or ''. */
  heroImage: string;
  /** A real video file for the wide hero (mp4/webm), or ''. */
  heroVideoFile: string;
}

export interface SeriesMediaInput {
  hero_url?: string | null;
  hero_video_url?: string | null;
  gallery?: unknown;
  videos?: unknown;
}

const FILE_RE = /\.(mp4|webm|m4v|mov)(\?|#|$)/i;
/** Hosts a video may be embedded from. Must match frame-src of the nginx CSP (Dockerfile). */
const EMBED_HOSTS = ['www.youtube-nocookie.com', 'player.vimeo.com', 'rutube.ru'];

const isHttps = (v: unknown): v is string => typeof v === 'string' && /^https:\/\/[^\s]+$/i.test(v.trim());

/** https address or a path on this site ("/x.mp4", never "//host"). */
const isUrl = (v: unknown): v is string => isHttps(v) || (typeof v === 'string' && /^\/[^/\s]/.test(v.trim()));

export const isVideoFile = (url: string | null | undefined): boolean => Boolean(url) && isUrl(url) && FILE_RE.test(url as string);

function hostOf(url: string): string {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
}

/** Embed address that the CSP allows, or ''. youtube.com/embed is moved to youtube-nocookie. */
export function safeEmbed(embed: unknown): string {
  if (!isHttps(embed)) return '';
  let u: URL;
  try { u = new URL(embed.trim()); } catch { return ''; }
  if (u.hostname === 'www.youtube.com' || u.hostname === 'youtube.com') {
    if (!u.pathname.startsWith('/embed/')) return '';
    u.hostname = 'www.youtube-nocookie.com';
  }
  if (!EMBED_HOSTS.includes(u.hostname.toLowerCase())) return '';
  if (u.hostname === 'rutube.ru' && !u.pathname.startsWith('/play/embed/')) return '';
  return u.toString();
}

/** Embed address of a YouTube page link (watch?v=, youtu.be, shorts), or ''. */
export function youtubeEmbed(url: string): string {
  let u: URL;
  try { u = new URL(url); } catch { return ''; }
  const h = u.hostname.replace(/^www\./, '').toLowerCase();
  let id = '';
  if (h === 'youtu.be') id = u.pathname.slice(1);
  else if (h === 'youtube.com' || h === 'm.youtube.com') id = u.pathname === '/watch' ? u.searchParams.get('v') ?? '' : /^\/(shorts|embed)\//.test(u.pathname) ? u.pathname.split('/')[2] ?? '' : '';
  return /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : '';
}

/** One feed/snapshot video entry to a block, or null when it has nothing usable. */
export function videoItem(v: unknown): VideoItem | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const url = isUrl(o.url) ? o.url.trim() : '';
  const kind = String(o.kind ?? o.provider ?? '').toLowerCase() || 'link';
  const embed = safeEmbed(o.embed_url) || (url ? youtubeEmbed(url) : '');
  if (embed) return { type: 'embed', src: embed, url: url || embed, kind };
  if (url && isVideoFile(url)) return { type: 'file', src: url, url, kind: 'file' };
  if (isHttps(o.embed_url) && isVideoFile(o.embed_url)) return { type: 'file', src: o.embed_url.trim(), url: o.embed_url.trim(), kind: 'file' };
  if (url) return { type: 'link', src: url, url, kind };
  return null;
}

function photoItem(p: unknown, alt: string): Photo | null {
  if (typeof p === 'string') return isUrl(p) ? { url: p.trim(), alt } : null;
  if (p && typeof p === 'object') {
    const o = p as Record<string, unknown>;
    const url = typeof o.url === 'string' ? o.url.trim() : '';
    if (!isUrl(url)) return null;
    return { url, alt: typeof o.caption === 'string' && o.caption.trim() ? o.caption.trim() : alt };
  }
  return null;
}

export function tourMedia(series: SeriesMediaInput, name = ''): TourMedia {
  const seenPhoto = new Set<string>();
  const photos: Photo[] = [];
  for (const p of Array.isArray(series.gallery) ? series.gallery : []) {
    const item = photoItem(p, name);
    if (item && !seenPhoto.has(item.url)) { seenPhoto.add(item.url); photos.push(item); }
  }

  const seenVideo = new Set<string>();
  const videos: VideoItem[] = [];
  const add = (v: VideoItem | null) => {
    if (v && !seenVideo.has(v.url) && !seenVideo.has(v.src)) { seenVideo.add(v.url); seenVideo.add(v.src); videos.push(v); }
  };
  for (const v of Array.isArray(series.videos) ? series.videos : []) add(videoItem(v));

  const heroVideo = typeof series.hero_video_url === 'string' ? series.hero_video_url.trim() : '';
  let heroVideoFile = '';
  if (isVideoFile(heroVideo)) heroVideoFile = heroVideo;
  // A page address of a video site in hero_video_url cannot play in a <video>: it goes to the video block instead.
  else if (isHttps(heroVideo)) add(videoItem({ url: heroVideo, kind: hostOf(heroVideo).includes('youtu') ? 'youtube' : 'link' }));

  const heroImage = isUrl(series.hero_url) ? series.hero_url.trim() : '';
  return { photos, videos, heroImage, heroVideoFile };
}
