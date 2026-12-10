import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { DataGateway } from '../data/data-gateway';

/** Organizer routes need a signed-in organizer; everyone else goes to the home page. */
export const organizerGuard: CanActivateFn = async () => {
  const gateway = inject(DataGateway);
  const router = inject(Router);
  const organizer = await gateway.currentOrganizer();
  return organizer ? true : router.createUrlTree(['/']);
};
