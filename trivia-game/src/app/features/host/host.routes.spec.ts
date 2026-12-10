import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { HOST_ROUTES } from './host.routes';

describe('host routes', () => {
  it('let the host screen decide whether it may be left', () => {
    const guard = HOST_ROUTES[0].canDeactivate![0] as (...args: unknown[]) => boolean;
    const ask = (mayLeave: boolean) =>
      guard(
        { mayLeave: () => mayLeave },
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
        {} as RouterStateSnapshot,
      );
    expect(ask(false)).toBe(false);
    expect(ask(true)).toBe(true);
  });
});
