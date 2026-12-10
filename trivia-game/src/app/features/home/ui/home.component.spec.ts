import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { SERVER_UNREACHABLE, ServerStatus } from '../../../core/data/server-status';
import { AUTH_MESSAGES, GOOGLE_MESSAGES, Home } from './home.component';

describe('Home screen', () => {
  async function submit(email: string, password: string, signup = false) {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DataGateway, useClass: MockDataGateway }],
    });
    const gateway = TestBed.inject(DataGateway);
    await gateway.signUp('dana@example.com', 'sandwich-42');
    await gateway.logout();
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    if (signup) el.querySelector<HTMLButtonElement>('.linkbtn')!.click();
    fixture.detectChanges();
    const set = (name: string, v: string) => {
      const input = el.querySelector<HTMLInputElement>(`input[name=${name}]`)!;
      input.value = v;
      input.dispatchEvent(new Event('input'));
    };
    set('email', email);
    set('password', password);
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
    return el;
  }

  it('shows a Hebrew error for a wrong password', async () => {
    const el = await submit('dana@example.com', 'nope-nope');
    expect(el.querySelector('.autherror')?.textContent).toContain(
      AUTH_MESSAGES['invalid-credentials'],
    );
  });

  it('shows a Hebrew error for a duplicate email on sign-up', async () => {
    const el = await submit('dana@example.com', 'sandwich-42', true);
    expect(el.querySelector('.autherror')?.textContent).toContain(AUTH_MESSAGES['duplicate-email']);
  });

  it('explains why Google sent the organizer back', async () => {
    const queryParamMap = convertToParamMap({ authError: 'google-cancelled' });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DataGateway, useClass: MockDataGateway },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap } } },
      ],
    });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const error = (fixture.nativeElement as HTMLElement).querySelector('.autherror');
    expect(error?.textContent).toContain(GOOGLE_MESSAGES['google-cancelled']);
  });

  it('enables the buttons again when the browser restores the page', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DataGateway, useClass: MockDataGateway }],
    });
    vi.spyOn(TestBed.inject(DataGateway), 'loginWithGoogle').mockReturnValue(new Promise(() => 0));
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const google = el.querySelector<HTMLButtonElement>('.googlebtn')!;
    google.click();
    fixture.detectChanges();
    expect(google.disabled).toBe(true);

    window.dispatchEvent(new Event('pageshow'));
    fixture.detectChanges();
    expect(google.disabled).toBe(false);
  });

  it('signs in with Google and moves to the organizer area, keeping one primary button', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DataGateway, useClass: MockDataGateway }],
    });
    const gateway = TestBed.inject(DataGateway);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const google = el.querySelector<HTMLButtonElement>('.googlebtn')!;

    expect(google.textContent).toContain('התחברות עם Google');
    expect(google.type).toBe('button');
    expect(google.matches('.glowbtn, .pillbtn')).toBe(false);
    expect(el.querySelectorAll('.glowbtn, .pillbtn')).toHaveLength(1);

    google.click();
    await fixture.whenStable();

    expect(await gateway.currentOrganizer()).toBeDefined();
    expect(navigate).toHaveBeenCalledWith('/organizer');
  });
});

describe('Home screen with a gateway that talks to a server', () => {
  async function render(gateway: Partial<DataGateway>) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DataGateway, useValue: { currentOrganizer: async () => undefined, ...gateway } },
      ],
    });
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    return fixture;
  }

  it('offers no Google button where Google login is not available', async () => {
    const fixture = await render({ supportsGoogleLogin: false });

    expect((fixture.nativeElement as HTMLElement).querySelector('.googlebtn')).toBeNull();
  });

  const alert = (el: HTMLElement) => el.querySelector('[role=alert]')?.textContent;
  const offline = () => Promise.reject(new Error('offline'));

  it('says so when it cannot even ask who is signed in', async () => {
    const fixture = await render({ currentOrganizer: offline });
    fixture.detectChanges();

    expect(alert(fixture.nativeElement as HTMLElement)).toContain(SERVER_UNREACHABLE);
  });

  it('says so when the guard sends a visitor back because the server is down', async () => {
    const fixture = await render({
      currentOrganizer: async () => ({ email: 'dana@example.com' }),
    });
    const el = fixture.nativeElement as HTMLElement;

    TestBed.inject(ServerStatus).unreachable.set(true);
    fixture.detectChanges();

    expect(alert(el)).toContain(SERVER_UNREACHABLE);
  });

  it('says so, and stays usable, when the server cannot be reached', async () => {
    const fixture = await render({ login: () => Promise.reject(new Error('offline')) });
    const el = fixture.nativeElement as HTMLElement;

    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('.autherror')?.textContent).toContain(SERVER_UNREACHABLE);
    expect(el.querySelector<HTMLButtonElement>('.glowbtn')!.disabled).toBe(false);
  });
});
