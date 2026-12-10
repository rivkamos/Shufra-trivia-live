import { Routes } from '@angular/router';
import { organizerGuard } from './core/guards/organizer.guard';

/**
 * App shell routes: composition only. Every feature owns its own `<feature>.routes.ts`
 * and is lazy loaded, so no feature code sits in the initial bundle.
 */
const loadHost = () => import('./features/host/host.routes').then((m) => m.HOST_ROUTES);

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadChildren: () => import('./features/home/home.routes').then((m) => m.HOME_ROUTES),
  },
  {
    path: 'organizer',
    canActivate: [organizerGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadChildren: () =>
          import('./features/organizer/organizer.routes').then((m) => m.ORGANIZER_ROUTES),
      },
      {
        path: 'lists',
        loadChildren: () =>
          import('./features/participant-lists/participant-lists.routes').then(
            (m) => m.PARTICIPANT_LISTS_ROUTES,
          ),
      },
      {
        path: 'games/:id',
        pathMatch: 'full',
        loadChildren: () =>
          import('./features/game-builder/game-builder.routes').then((m) => m.GAME_BUILDER_ROUTES),
      },
      // The organizer's own game: guarded, runs their questions and timers.
      { path: 'games/:id/host', loadChildren: loadHost },
    ],
  },
  // Public demo path (ticket 05 left it open): fixed demo data, no id, no account needed.
  { path: 'host', loadChildren: loadHost },
  {
    path: 'phone',
    loadChildren: () => import('./features/phone/phone.routes').then((m) => m.PHONE_ROUTES),
  },
  // Simulation console (ticket 16): public like /host and /phone, it only talks to a host over the answer channel.
  {
    path: 'console',
    loadChildren: () =>
      import('./features/simulation-console/simulation-console.routes').then(
        (m) => m.SIMULATION_CONSOLE_ROUTES,
      ),
  },
  { path: '**', redirectTo: '' },
];
