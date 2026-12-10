import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { ANSWER_CHANNEL } from '../../../core/tokens';
import { SIMULATION_CLOCK, SIMULATION_RANDOM } from '../simulation.tokens';
import { createLinkedChannels } from '../../../core/testing/linked-answer-channels';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { Clock, GameCore } from '../../../core/domain/game-core';
import { SimulationConsole } from './simulation-console.component';

const noClock: Clock = { now: () => 0, setTimeout: () => () => undefined };

describe('Simulation console screen', () => {
  async function open(query: Record<string, string> = {}, videoUrl?: string) {
    const demo = await new MockDataGateway().getGame();
    const game = videoUrl ? { ...demo, question: { ...demo.question, videoUrl } } : demo;
    const [hostEnd, consoleEnd] = createLinkedChannels();
    const core = new GameCore(game, hostEnd);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ANSWER_CHANNEL, useValue: consoleEnd },
        { provide: SIMULATION_CLOCK, useValue: noClock },
        { provide: SIMULATION_RANDOM, useValue: () => 0.3 },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
        },
      ],
    });
    const fixture = TestBed.createComponent(SimulationConsole);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const type = (selector: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const click = (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
    };
    return { game, core, fixture, el, type, click };
  }

  it('connects with a room code, adds an unknown caller and the host shows it as unknown', async () => {
    const { core, el, type, click, fixture } = await open();
    type('input[name=room]', '4821');
    click('[data-connect]');
    type('input[name=phone]', '0509999999');
    click('[data-add-caller]');
    expect(core.state().unknownCallers).toEqual(['+972509999999']);
    expect(el.textContent).toContain('לא מוכר');
    fixture.detectChanges();
  });

  it('prefills and connects from the room query parameter, then sends a key per caller', async () => {
    const { core, el, click } = await open({ room: '4821' });
    click('[data-add-known]');
    expect(core.state().joined.length).toBe(5);
    core.start();
    el.querySelectorAll<HTMLElement>('[data-key="2"]')[0].click();
    expect(core.state().answeredCount).toBe(1);
  });

  it('during a video preview says answers are closed and a keypress is not counted', async () => {
    const { core, el, click } = await open({ room: '4821' }, 'https://youtu.be/dQw4w9WgXcQ');
    click('[data-add-known]');
    core.start();
    click('[data-key="2"]');
    expect(el.textContent).toContain('סרטון מוצג, התשובות עוד לא נפתחו');
    expect(el.textContent).toContain('השאלה לא פתוחה');
    expect(core.state().answeredCount).toBe(0);
  });
});
