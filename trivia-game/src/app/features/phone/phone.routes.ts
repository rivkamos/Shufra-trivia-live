import { Routes } from '@angular/router';

/** Participant screen: join by phone (or name) and answer. */
export const PHONE_ROUTES: Routes = [
  { path: '', loadComponent: () => import('./ui/phone.component').then((m) => m.Phone) },
];
