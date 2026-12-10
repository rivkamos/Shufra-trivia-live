/**
 * Pure rules for a question video link. No DOM, no Angular.
 * The link is only ever parsed into { provider, id }; the embed URL is rebuilt from a fixed
 * template, so nothing the organizer typed (host, path, query) can reach an iframe src.
 */

export type VideoProvider = 'youtube' | 'vimeo';
export interface VideoRef {
  provider: VideoProvider;
  id: string;
}

export type VideoLinkError = 'invalid-link' | 'unsupported-provider';
export type VideoLinkResult = { ok: true; video: VideoRef } | { ok: false; error: VideoLinkError };

export const MAX_VIDEO_LINK_LENGTH = 300;

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_HOSTS = [
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
];

const VIMEO_ID = /^[0-9]{1,12}$/;
const VIMEO_HOSTS = ['vimeo.com', 'www.vimeo.com'];

const fail = (error: VideoLinkError): VideoLinkResult => ({ ok: false, error });
const vimeo = (id: string | undefined): VideoLinkResult =>
  id && VIMEO_ID.test(id) ? { ok: true, video: { provider: 'vimeo', id } } : fail('invalid-link');
const youtube = (id: string | undefined | null): VideoLinkResult =>
  id && YOUTUBE_ID.test(id)
    ? { ok: true, video: { provider: 'youtube', id } }
    : fail('invalid-link');

/** Parses a pasted link into a provider and id, or says why it is refused. Exact-host allowlist, https/http only. */
export function parseVideoLink(link: string): VideoLinkResult {
  const trimmed = link.trim();
  if (!trimmed || trimmed.length > MAX_VIDEO_LINK_LENGTH) return fail('invalid-link');
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return fail('invalid-link');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return fail('invalid-link');
  if (url.username || url.password || url.port) return fail('invalid-link');
  const segments = url.pathname.split('/').filter(Boolean);
  if (YOUTUBE_HOSTS.includes(url.hostname)) {
    if (segments[0] === 'watch') return youtube(url.searchParams.get('v'));
    if (segments[0] === 'embed' || segments[0] === 'shorts') return youtube(segments[1]);
    return fail('invalid-link');
  }
  if (url.hostname === 'youtu.be') return youtube(segments[0]);
  if (VIMEO_HOSTS.includes(url.hostname))
    return segments.length === 1 ? vimeo(segments[0]) : fail('invalid-link');
  if (url.hostname === 'player.vimeo.com') {
    return segments.length === 2 && segments[0] === 'video'
      ? vimeo(segments[1])
      : fail('invalid-link');
  }
  return fail('unsupported-provider');
}

/**
 * The only way an embed URL is made: a fixed template filled with a validated id.
 * No autoplay (the host starts playback). Returns undefined for an id that fails its own check,
 * so a hand-made reference can never inject anything either.
 */
export function buildEmbedUrl(video: VideoRef): string | undefined {
  if (video.provider === 'youtube') {
    return YOUTUBE_ID.test(video.id)
      ? `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&playsinline=1`
      : undefined;
  }
  if (video.provider === 'vimeo') {
    return VIMEO_ID.test(video.id) ? `https://player.vimeo.com/video/${video.id}?dnt=1` : undefined;
  }
  return undefined;
}

/** True when the stored reference is a link that parses. The gateway uses this; anything else is refused. */
export function isStoredVideoRef(value: string): boolean {
  return parseVideoLink(value).ok;
}
