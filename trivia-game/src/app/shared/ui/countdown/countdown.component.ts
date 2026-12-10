import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  input,
  signal,
} from '@angular/core';

/** Big seconds-left number, the star of the question screen. Display only: the core decides when answering closes. */
@Component({
  selector: 'app-countdown',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="big timer" [class.urgent]="left() <= 5" role="timer" aria-live="off">{{
    left()
  }}</span>`,
})
export class Countdown implements OnDestroy {
  readonly endsAt = input<number | undefined>(undefined);
  private readonly now = signal(Date.now());
  private readonly interval = setInterval(() => this.now.set(Date.now()), 200);

  protected readonly left = computed(() => {
    const end = this.endsAt();
    return end === undefined ? 0 : Math.max(0, Math.ceil((end - this.now()) / 1000));
  });

  ngOnDestroy(): void {
    clearInterval(this.interval);
  }
}
