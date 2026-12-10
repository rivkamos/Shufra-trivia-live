import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LeaderboardRow } from '../../../core/domain/model';

@Component({
  selector: 'app-leaderboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (row of rows(); track row.name) {
      <div class="row" [class.r1]="row.rank === 1 && row.score > 0">
        <span class="n">{{ row.rank }}</span>
        <b class="name">{{ row.name }}</b>
        <span class="sc" [class.lime]="row.rank === 1 && row.score > 0">{{ row.score }}</span>
      </div>
    } @empty {
      <p class="muted center">אין עדיין משתתפים</p>
    }
  `,
})
export class Leaderboard {
  readonly rows = input.required<LeaderboardRow[]>();
}
