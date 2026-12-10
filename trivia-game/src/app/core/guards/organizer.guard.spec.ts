import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { DataGateway } from '../data/data-gateway';
import { MockDataGateway } from '../data/mock-data-gateway';
import { ServerStatus } from '../data/server-status';
import { organizerGuard } from './organizer.guard';

describe('organizerGuard', () => {
  const run = () =>
    TestBed.runInInjectionContext(() =>
      organizerGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    ) as Promise<boolean | UrlTree>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DataGateway, useClass: MockDataGateway }],
    });
  });

  it('sends a signed-out visitor to the home page', async () => {
    const result = await run();
    expect(result instanceof UrlTree && TestBed.inject(Router).serializeUrl(result)).toBe('/');
  });

  it('sends the visitor home, flagged, when the server cannot be reached', async () => {
    vi.spyOn(TestBed.inject(DataGateway), 'currentOrganizer').mockRejectedValue(new Error('offline'));

    const result = await run();

    expect(result instanceof UrlTree && TestBed.inject(Router).serializeUrl(result)).toBe('/');
    expect(TestBed.inject(ServerStatus).unreachable()).toBe(true);
  });

  it('lets a signed-in organizer through', async () => {
    await TestBed.inject(DataGateway).signUp('dana@example.com', 'sandwich-42');
    expect(await run()).toBe(true);
  });
});
