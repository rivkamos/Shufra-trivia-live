import { Routes } from '@angular/router';

/** Organizer dashboard: the signed-in organizer's games. */
export const ORGANIZER_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./ui/organizer.component').then((m) => m.Organizer) },
];
