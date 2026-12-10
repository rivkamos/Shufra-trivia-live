import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import { MockDataGateway } from '../../../core/data/mock-data-gateway';
import { LIST_MESSAGES, ParticipantLists } from './participant-lists.component';
import { IMPORT_REASON_MESSAGES } from '../domain/import-report';

describe('Participant lists screen', () => {
  async function open() {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DataGateway, useClass: MockDataGateway }],
    });
    const gateway = TestBed.inject(DataGateway);
    await gateway.signUp('dana@example.com', 'sandwich-42');
    const fixture = TestBed.createComponent(ParticipantLists);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
    };
    await settle();
    const type = (name: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(`input[name=${name}]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const submit = async (selector: string) => {
      el.querySelector(selector)!.dispatchEvent(new Event('submit'));
      await settle();
    };
    const click = async (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      await settle();
    };
    const addPerson = async (name: string, phone: string) => {
      type('name', name);
      type('phone', phone);
      await submit('form.personform');
    };
    const createList = async (name: string) => {
      type('listName', name);
      await submit('form.listform');
    };
    return { el, gateway, settle, type, click, submit, addPerson, createList };
  }

  it('creates a list, adds a participant with a formatted phone and shows it', async () => {
    const { el, gateway, addPerson, createList } = await open();
    await createList('חברי המועדון');
    await addPerson('דנה כהן', '050-1234567');
    expect((await gateway.listParticipantLists())[0].participants[0].phone).toBe('+972501234567');
    expect(el.querySelector('.people li')?.textContent).toContain('דנה כהן');
    expect(el.querySelector('.people li')?.textContent).toContain('0501234567');
  });

  it('explains in Hebrew an invalid phone, a missing name and a duplicate', async () => {
    const { el, addPerson, createList } = await open();
    await createList('חברי המועדון');
    await addPerson('דנה', '12ab');
    expect(el.querySelector('.personform .formerror')?.textContent).toContain(
      LIST_MESSAGES['invalid-phone'],
    );
    await addPerson('דנה', '0501234567');
    await addPerson('יוסי', '+972501234567');
    expect(el.querySelector('.personform .formerror')?.textContent).toContain(
      LIST_MESSAGES['duplicate-phone'],
    );
    expect(el.querySelectorAll('.people li')).toHaveLength(1);
  });

  it('edits a participant, blocks an edit into a duplicate, and deletes after confirmation', async () => {
    const { el, gateway, type, click, submit, addPerson, createList } = await open();
    await createList('חברי המועדון');
    await addPerson('דנה', '0501234567');
    await addPerson('יוסי', '0527654321');
    await click('[data-edit="1"]');
    type('phone', '050-123-4567');
    await submit('form.personform');
    expect(el.querySelector('.personform .formerror')?.textContent).toContain(
      LIST_MESSAGES['duplicate-phone'],
    );
    type('phone', '0541112233');
    await submit('form.personform');
    expect((await gateway.listParticipantLists())[0].participants[1].phone).toBe('+972541112233');
    await click('[data-delete="0"]');
    await click('[data-confirm-delete]');
    expect((await gateway.listParticipantLists())[0].participants.map((p) => p.name)).toEqual([
      'יוסי',
    ]);
  });

  it.each(['add', 'update'] as const)(
    'says so and leaves the form usable when the %s request fails',
    async (kind) => {
      const { el, gateway, type, click, submit, addPerson, createList } = await open();
      await createList('רשימה');
      if (kind === 'add') {
        vi.spyOn(gateway, 'addListParticipant').mockRejectedValue(new Error('500'));
        await addPerson('דנה', '0501234567');
      } else {
        await addPerson('דנה', '0501234567');
        vi.spyOn(gateway, 'updateListParticipant').mockRejectedValue(new Error('500'));
        await click('[data-edit="0"]');
        type('name', 'אחר');
        await submit('form.personform');
      }

      expect(el.querySelector('.personform .formerror')?.textContent).toContain('השמירה נכשלה');
      expect(el.querySelector<HTMLButtonElement>('.personform [type=submit]')!.disabled).toBe(
        false,
      );
    },
  );

  describe('import', () => {
    const FILE =
      'שם,טלפון\nדנה כהן,050-1234567\nיוסי,052-7654321\nדנה שוב,+972501234567\nנועה,123\nקיים,0586667788\n';

    async function chooseFile(
      ctx: Awaited<ReturnType<typeof open>>,
      text: string,
      name = 'אנשים.csv',
    ) {
      const input = ctx.el.querySelector<HTMLInputElement>('input[name=importFile]')!;
      Object.defineProperty(input, 'files', {
        value: [new File([text], name)],
        configurable: true,
      });
      input.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 20));
      await ctx.settle();
    }

    it('shows a report with counts and Hebrew reasons, saves nothing, then saves only valid rows on confirmation', async () => {
      const ctx = await open();
      await ctx.createList('חברי המועדון');
      await ctx.addPerson('קיים', '0586667788');
      await chooseFile(ctx, FILE);
      const { el, gateway } = ctx;

      expect(el.querySelector('[data-accepted]')?.textContent).toBe('2');
      expect(el.querySelector('[data-rejected]')?.textContent).toBe('3');
      const rows = Array.from(el.querySelectorAll('[data-rejected-row]')).map((r) => r.textContent);
      expect(rows[0]).toContain('שורה 4');
      expect(rows[0]).toContain(IMPORT_REASON_MESSAGES['duplicate-in-file']);
      expect(rows[1]).toContain(IMPORT_REASON_MESSAGES['invalid-phone']);
      expect(rows[2]).toContain(IMPORT_REASON_MESSAGES['duplicate-in-list']);
      expect((await gateway.listParticipantLists())[0].participants).toHaveLength(1);

      await ctx.click('[data-confirm-import]');
      const saved = (await gateway.listParticipantLists())[0].participants.map((p) => p.name);
      expect(saved).toEqual(['קיים', 'דנה כהן', 'יוסי']);
      expect(el.querySelector('[data-report]')).toBeNull();
      expect(el.querySelectorAll('.people li')).toHaveLength(3);
    });

    it('makes confirm the only glowing button while a report is ready, and cancel saves nothing', async () => {
      const ctx = await open();
      await ctx.createList('רשימה');
      expect(ctx.el.querySelectorAll('.glowbtn')).toHaveLength(1);
      await chooseFile(ctx, FILE);
      const glowing = ctx.el.querySelectorAll('.glowbtn');
      expect(glowing).toHaveLength(1);
      expect(glowing[0].hasAttribute('data-confirm-import')).toBe(true);
      await ctx.click('[data-cancel-import]');
      expect(ctx.el.querySelector('[data-report]')).toBeNull();
      expect((await ctx.gateway.listParticipantLists())[0].participants).toEqual([]);
    });

    it('says so and leaves the buttons usable when the import request fails', async () => {
      const ctx = await open();
      await ctx.createList('רשימה');
      await chooseFile(ctx, FILE);
      vi.spyOn(ctx.gateway, 'importListParticipants').mockRejectedValue(new Error('500'));

      await ctx.click('[data-confirm-import]');

      expect(ctx.el.querySelector('.importbox .formerror')?.textContent).toContain('הייבוא נכשל');
      const confirm = ctx.el.querySelector<HTMLButtonElement>('[data-confirm-import]')!;
      expect(confirm.disabled).toBe(false);
      expect(ctx.el.querySelector<HTMLButtonElement>('.personform [type=submit]')!.disabled).toBe(
        false,
      );
    });

    it('explains in Hebrew a file it cannot read', async () => {
      const ctx = await open();
      await ctx.createList('רשימה');
      await chooseFile(ctx, 'x', 'a.pdf');
      expect(ctx.el.querySelector('.importbox .formerror')?.textContent).toContain('לא ניתן לקרוא');
    });
  });

  it('links back to the organizer area', async () => {
    const { el } = await open();
    expect(el.querySelector('a[href="/organizer"]')).not.toBeNull();
  });
});
