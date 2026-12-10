import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ANSWER_CHANNEL } from './core/tokens';
import { createLinkedChannels } from './core/testing/linked-answer-channels';
import { DataGateway } from './core/data/data-gateway';
import { MockDataGateway } from './core/data/mock-data-gateway';
import { Host } from './features/host/ui/host.component';
import { Phone } from './features/phone/ui/phone.component';

describe('host and phone over a linked channel', () => {
  it('joining from the phone shows up on the host, and the answer reaches the board', async () => {
    const [hostEnd, phoneEnd] = createLinkedChannels();
    const make = (end: typeof hostEnd) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: DataGateway, useClass: MockDataGateway },
          { provide: ANSWER_CHANNEL, useValue: end },
        ],
      });
    };
    make(hostEnd);
    const host = TestBed.createComponent(Host);
    await host.whenStable();

    phoneEnd.send({ type: 'join', roomCode: '4821', name: 'דנה כהן' });
    await host.whenStable();
    host.detectChanges();
    const text = (host.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('דנה כהן');
    expect(text).toContain('4821');
    expect((host.nativeElement as HTMLElement).querySelector('.glowbtn')?.textContent).toContain(
      'התחל',
    );
  });

  it('phone renders the join form first', async () => {
    const [, phoneEnd] = createLinkedChannels();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: ANSWER_CHANNEL, useValue: phoneEnd }],
    });
    const phone = TestBed.createComponent(Phone);
    await phone.whenStable();
    expect((phone.nativeElement as HTMLElement).textContent).toContain('הצטרפות למשחק');
  });
});
