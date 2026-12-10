import { Routes } from '@angular/router';

/** Saved participant lists: CRUD and CSV/Excel import. */
export const PARTICIPANT_LISTS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./ui/participant-lists.component').then((m) => m.ParticipantLists),
  },
];
