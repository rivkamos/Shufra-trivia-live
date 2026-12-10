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

  it('lets a signed-in organizer through', async () => {
    await TestBed.inject(DataGateway).signUp('dana@example.com', 'sandwich-42');
    expect(await run()).toBe(true);
  });
});
