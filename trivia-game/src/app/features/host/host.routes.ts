import { Routes } from '@angular/router';

/** Host screen. Under /organizer/games/:id/host it runs that game; at /host it runs the public demo. */
export const HOST_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./ui/host.component').then((m) => m.Host),
    // Typed structurally, so the routes file does not pull the component into its chunk.
    canDeactivate: [(host: { mayLeave(): boolean }) => host.mayLeave()],
  },
];
