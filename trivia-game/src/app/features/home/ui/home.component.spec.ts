import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { AUTH_MESSAGES, Home } from './home.component';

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
});
