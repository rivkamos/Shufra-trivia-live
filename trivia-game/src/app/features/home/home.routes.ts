import { Routes } from '@angular/router';

/** Landing page: organizer sign-up and login. */
export const HOME_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./ui/home.component').then((m) => m.Home) },
];
