import { InjectionToken } from '@angular/core';
import { Clock, realClock } from '../../core/domain/game-core';

/** Time source for automatic simulation (ticket 16); tests inject a fake clock. */
export const SIMULATION_CLOCK = new InjectionToken<Clock>('SIMULATION_CLOCK', {
  factory: () => realClock,
});

/** Random source in [0, 1) for automatic simulation; tests inject a fixed sequence. */
export const SIMULATION_RANDOM = new InjectionToken<() => number>('SIMULATION_RANDOM', {
  factory: () => Math.random,
});
