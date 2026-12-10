import { TestBed } from '@angular/core/testing';
import { QuestionVideoPlayer } from './question-video-player.component';

describe('QuestionVideoPlayer (defence in depth)', () => {
  function render(video: string | undefined): HTMLElement {
    const fixture = TestBed.createComponent(QuestionVideoPlayer);
    fixture.componentRef.setInput('video', video);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders an iframe for a Vimeo link using the generated URL', () => {
    const el = render('https://vimeo.com/123456789?autoplay=1');
    expect(el.querySelector('iframe')?.getAttribute('src')).toBe(
      'https://player.vimeo.com/video/123456789?dnt=1',
    );
  });

  it('renders nothing for a bad or missing reference, even if one slipped past the gateway', () => {
    for (const bad of [
      'javascript:alert(1)',
      'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ',
      '',
      undefined,
    ]) {
      expect(render(bad).querySelector('iframe'), String(bad)).toBeNull();
    }
  });

  it('brings its own styles, so the player is a large centred 16:9 frame wherever it is used', () => {
    const el = render('https://vimeo.com/123456789');
    document.body.append(el);
    const style = getComputedStyle(el.querySelector('iframe')!);
    expect(style.aspectRatio).toBe('16 / 9');
    expect(style.display).toBe('block');
    el.remove();
  });
});
