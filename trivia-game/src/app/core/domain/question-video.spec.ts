import { buildEmbedUrl, isStoredVideoRef, parseVideoLink } from './question-video';

const YT = 'dQw4w9WgXcQ';

describe('parseVideoLink (pure, no DOM)', () => {
  it('accepts the YouTube link shapes and returns provider and id', () => {
    for (const link of [
      `https://www.youtube.com/watch?v=${YT}`,
      `https://youtube.com/watch?v=${YT}&t=10s`,
      `https://m.youtube.com/watch?v=${YT}`,
      `https://youtu.be/${YT}`,
      `https://youtu.be/${YT}?si=abc`,
      `https://www.youtube.com/embed/${YT}`,
      `https://www.youtube-nocookie.com/embed/${YT}`,
      `https://www.youtube.com/shorts/${YT}`,
    ]) {
      expect(parseVideoLink(link)).toEqual({ ok: true, video: { provider: 'youtube', id: YT } });
    }
  });

  it('rejects javascript:, data:, other schemes, other hosts and lookalike hosts', () => {
    for (const link of [
      'javascript:alert(1)',
      `javascript://www.youtube.com/%0Aalert(1)//watch?v=${YT}`,
      'data:text/html,<script>alert(1)</script>',
      `ftp://www.youtube.com/watch?v=${YT}`,
      `https://youtube.com.evil.com/watch?v=${YT}`,
      `https://evil.com/youtube.com/watch?v=${YT}`,
      `https://notyoutube.com/watch?v=${YT}`,
      `https://youtube.com@evil.com/watch?v=${YT}`,
      `https://www.youtube.com@evil.com/embed/${YT}`,
      `https://user:pw@www.youtube.com/watch?v=${YT}`,
      `https://www.youtube.com:8443/watch?v=${YT}`,
      `https://www.youtube.com./watch?v=${YT}`,
      `https://youtu.be.evil.com/${YT}`,
      `https://evil.com/?u=https://youtu.be/${YT}`,
      'https://example.com/video.mp4',
    ]) {
      expect(parseVideoLink(link).ok, link).toBe(false);
    }
  });
});

describe('parseVideoLink: Vimeo', () => {
  it('accepts vimeo.com/<digits> and player.vimeo.com/video/<digits>', () => {
    for (const link of [
      'https://vimeo.com/123456789',
      'https://www.vimeo.com/123456789',
      'https://vimeo.com/123456789?share=copy',
      'https://player.vimeo.com/video/123456789',
      'https://player.vimeo.com/video/123456789?h=abcdef',
    ]) {
      expect(parseVideoLink(link), link).toEqual({
        ok: true,
        video: { provider: 'vimeo', id: '123456789' },
      });
    }
  });
});

describe('parseVideoLink: Vimeo rejections', () => {
  it('rejects non-numeric ids, other paths and lookalike Vimeo hosts', () => {
    for (const link of [
      'https://vimeo.com/abc',
      'https://vimeo.com/123/../x',
      'https://vimeo.com/channels/staffpicks',
      'https://vimeo.com/',
      'https://player.vimeo.com/video/abc',
      'https://player.vimeo.com/123456789',
      'https://vimeo.com.evil.com/123456789',
      'https://evilvimeo.com/123456789',
      'https://vimeo.com@evil.com/123456789',
      `https://vimeo.com/${'9'.repeat(20)}`,
    ]) {
      expect(parseVideoLink(link).ok, link).toBe(false);
    }
  });
});

describe('buildEmbedUrl (fixed templates, never the raw link)', () => {
  it('builds a youtube-nocookie embed from the id only, without autoplay', () => {
    expect(buildEmbedUrl({ provider: 'youtube', id: YT })).toBe(
      `https://www.youtube-nocookie.com/embed/${YT}?rel=0&playsinline=1`,
    );
  });
});

describe('buildEmbedUrl: more', () => {
  it('builds a player.vimeo.com embed from the id only, with do-not-track', () => {
    expect(buildEmbedUrl({ provider: 'vimeo', id: '123456789' })).toBe(
      'https://player.vimeo.com/video/123456789?dnt=1',
    );
  });

  it('never carries anything from the typed link: query, host or autoplay', () => {
    const parsed = parseVideoLink(`https://www.youtube.com/watch?v=${YT}&autoplay=1&list=x`);
    if (!parsed.ok) throw new Error('setup');
    const url = buildEmbedUrl(parsed.video)!;
    expect(url).not.toContain('autoplay');
    expect(url).not.toContain('list=');
  });

  it('refuses a hand-made reference with a bad id', () => {
    expect(buildEmbedUrl({ provider: 'youtube', id: '"><script>' })).toBeUndefined();
    expect(buildEmbedUrl({ provider: 'vimeo', id: 'abc' })).toBeUndefined();
  });
});

describe('isStoredVideoRef', () => {
  it('is true only for a link that parses', () => {
    expect(isStoredVideoRef(`https://youtu.be/${YT}`)).toBe(true);
    expect(isStoredVideoRef('javascript:alert(1)')).toBe(false);
    expect(isStoredVideoRef(`https://youtube.com.evil.com/watch?v=${YT}`)).toBe(false);
  });
});
