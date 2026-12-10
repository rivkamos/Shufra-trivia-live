import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { LeaderboardRow } from '../../../core/domain/model';

@Component({
  selector: 'app-leaderboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (row of visible(); track row.id) {
      <div class="row" [class.r1]="row.rank === 1 && row.score > 0">
        <span class="n">{{ row.rank }}</span>
        <b class="name">{{ row.name }}</b>
        <span class="sc" [class.lime]="row.rank === 1 && row.score > 0">{{ row.score }}</span>
      </div>
    } @empty {
      <p class="muted center">אין עדיין משתתפים</p>
    }
    @if (limit() && rows().length > limit()!) {
      <p class="center">
        <button
          type="button"
          class="linkbtn"
          data-toggle-rows
          [attr.aria-expanded]="expanded()"
          (click)="expanded.set(!expanded())"
        >
          {{ expanded() ? 'הצג רק את המובילים' : 'הצג את כל ' + rows().length + ' המשתתפים' }}
        </button>
      </p>
    }
  `,
})
export class Leaderboard {
  readonly rows = input.required<LeaderboardRow[]>();
  /** Show only this many rows until asked for all. Missing means no limit. */
  readonly limit = input<number>();

  protected readonly expanded = signal(false);
  protected readonly visible = computed(() =>
    this.expanded() ? this.rows() : this.rows().slice(0, this.limit()),
  );
}
