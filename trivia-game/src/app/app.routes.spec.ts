import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { ANSWER_CHANNEL } from './core/tokens';
import { DataGateway } from './core/data/data-gateway';
import { MockDataGateway } from './core/data/mock-data-gateway';
import { createLinkedChannels } from './core/testing/linked-answer-channels';
import { GameBuilder } from './features/game-builder/ui/game-builder.component';
import { Host } from './features/host/ui/host.component';

// Features are lazy loaded through their own routes files; the :id of the shell route
// must still reach the feature component.
describe('app routes', () => {
  async function signedInHarness(): Promise<RouterTestingHarness> {
    const gateway = new MockDataGateway();
    await gateway.signUp('dana@example.com', 'sandwich-42');
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: DataGateway, useValue: gateway },
        { provide: ANSWER_CHANNEL, useValue: createLinkedChannels()[0] },
      ],
    });
    return RouterTestingHarness.create();
  }

  it('passes the game id to the game builder', async () => {
    const harness = await signedInHarness();
    await harness.navigateByUrl('/organizer/games/g-42');
    const builder = harness.fixture.debugElement.query(By.directive(GameBuilder));
    expect(builder.injector.get(ActivatedRoute).snapshot.paramMap.get('id')).toBe('g-42');
  });

  it('passes the game id to the organizer host screen', async () => {
    const harness = await signedInHarness();
    await harness.navigateByUrl('/organizer/games/g-42/host');
    const host = harness.fixture.debugElement.query(By.directive(Host));
    expect(host.injector.get(ActivatedRoute).snapshot.paramMap.get('id')).toBe('g-42');
  });

  it('serves the public demo host without an id', async () => {
    const harness = await signedInHarness();
    await harness.navigateByUrl('/host');
    const host = harness.fixture.debugElement.query(By.directive(Host));
    expect(host.injector.get(ActivatedRoute).snapshot.paramMap.get('id')).toBeNull();
  });
});
