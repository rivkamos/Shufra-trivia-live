import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { buildEmbedUrl, parseVideoLink } from '../../../core/domain/question-video';

/**
 * Embedded player for a question video. The stored reference is re-parsed here and the iframe src is
 * rebuilt from a fixed template, so the organizer's raw link never reaches the DOM. An invalid
 * reference renders nothing. No autoplay: the host starts playback.
 */
@Component({
  selector: 'app-question-video-player',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .qvideo {
      display: block;
      margin: 0 auto 24px;
      width: min(100%, calc(34vh * 16 / 9));
      aspect-ratio: 16 / 9;
      border: 2px solid #ffffff1a;
      border-radius: 18px;
      background: #000;
    }
    @media (prefers-contrast: more) {
      .qvideo {
        border-color: #ffffffaa;
      }
    }
    @media (forced-colors: active) {
      .qvideo {
        border: 2px solid CanvasText;
      }
    }
  `,
  template: `
    @if (src(); as url) {
      <iframe
        class="qvideo"
        data-question-video
        [src]="url"
        title="סרטון השאלה"
        sandbox="allow-scripts allow-same-origin allow-presentation"
        allow="encrypted-media; fullscreen; picture-in-picture"
        referrerpolicy="strict-origin-when-cross-origin"
        loading="lazy"
      ></iframe>
    }
  `,
})
export class QuestionVideoPlayer {
  readonly video = input<string | undefined>(undefined);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly src = computed<SafeResourceUrl | undefined>(() => {
    const link = this.video();
    const parsed = link ? parseVideoLink(link) : undefined;
    const embed = parsed?.ok ? buildEmbedUrl(parsed.video) : undefined;
    // Only the generated, allowlisted URL is ever marked trusted.
    return embed ? this.sanitizer.bypassSecurityTrustResourceUrl(embed) : undefined;
  });
}
