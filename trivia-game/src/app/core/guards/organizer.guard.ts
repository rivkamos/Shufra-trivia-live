import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { DataGateway } from '../data/data-gateway';
import { ServerStatus } from '../data/server-status';

/** Organizer routes need a signed-in organizer; everyone else goes to the home page. */
export const organizerGuard: CanActivateFn = async () => {
  const gateway = inject(DataGateway);
  const router = inject(Router);
  const server = inject(ServerStatus);
  const home = router.createUrlTree(['/']);
  try {
    const organizer = await gateway.currentOrganizer();
    server.unreachable.set(false);
    return organizer ? true : home;
  } catch {
    // The home page says why the visitor is back there.
    server.unreachable.set(true);
    return home;
  }
};
