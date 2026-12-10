import { Routes } from '@angular/router';

/** Simulation console: simulated callers that talk to a host over the answer channel. */
export const SIMULATION_CONSOLE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./ui/simulation-console.component').then((m) => m.SimulationConsole),
  },
];
