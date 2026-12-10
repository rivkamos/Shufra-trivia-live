import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DataGateway } from '../../../core/data/data-gateway';
import {
  ImportParticipantsResult,
  ParticipantList,
  ParticipantListError,
  ParticipantListResult,
} from '../../../core/domain/model';
import { toDisplayPhone } from '../../../core/domain/phone-number';
import { ImportReport, IMPORT_REASON_MESSAGES, buildImportReport } from '../domain/import-report';
import { readImportRows } from '../data/import-file';

/** Hebrew text for each reason the gateway can refuse a list or participant change. */
export const LIST_MESSAGES: Record<ParticipantListError, string> = {
  'not-signed-in': 'ההתחברות פגה. התחברו מחדש.',
  'not-found': 'הרשימה או המשתתף לא נמצאו.',
  'list-name-required': 'יש להזין שם לרשימה.',
  'list-name-too-long': 'שם הרשימה ארוך מדי (עד 100 תווים).',
  'list-full': 'הרשימה מלאה (עד 5,000 משתתפים).',
  'name-required': 'יש להזין שם למשתתף.',
  'name-too-long': 'השם ארוך מדי (עד 100 תווים).',
  'invalid-phone': 'מספר הטלפון אינו תקין. לדוגמה 050-1234567 או +972501234567.',
  'duplicate-phone': 'מספר הטלפון הזה כבר קיים ברשימה.',
};

/** Protected organizer screen: participant lists kept in the account, independent of any game. */
@Component({
  selector: 'app-participant-lists',
  imports: [RouterLink],
  templateUrl: './participant-lists.component.html',
  styleUrl: './participant-lists.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParticipantLists {
  private readonly gateway = inject(DataGateway);
  protected readonly lists = signal<ParticipantList[]>([]);
  protected readonly selectedId = signal<string | undefined>(undefined);
  protected readonly selected = computed(() =>
    this.lists().find((l) => l.id === this.selectedId()),
  );
  protected readonly listName = signal('');
  protected readonly listError = signal('');
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  /** Participant loaded in the form, or undefined when adding a new one. */
  protected readonly editingId = signal<string | undefined>(undefined);
  protected readonly confirmingDelete = signal<string | undefined>(undefined);
  protected readonly display = toDisplayPhone;
  protected readonly report = signal<ImportReport | undefined>(undefined);
  protected readonly importError = signal('');
  protected readonly importDone = signal('');
  protected readonly reasons = IMPORT_REASON_MESSAGES;

  constructor() {
    this.gateway.listParticipantLists().then((lists) => {
      this.lists.set(lists);
      this.selectedId.set(lists[0]?.id);
    });
  }

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected async createList(): Promise<void> {
    this.listError.set('');
    const result = await this.gateway.createParticipantList(this.listName());
    if (!result.ok) return this.listError.set(LIST_MESSAGES[result.error]);
    this.lists.update((all) => [...all, result.list]);
    this.listName.set('');
    this.select(result.list.id);
  }

  protected select(id: string): void {
    this.selectedId.set(id);
    this.clearImport();
    this.resetForm();
    this.confirmingDelete.set(undefined);
  }

  protected async submit(): Promise<void> {
    const listId = this.selectedId();
    if (!listId) return;
    this.busy.set(true);
    this.error.set('');
    const input = { name: this.name(), phone: this.phone() };
    const editing = this.editingId();
    let result: ParticipantListResult;
    try {
      result =
        editing === undefined
          ? await this.gateway.addListParticipant(listId, input)
          : await this.gateway.updateListParticipant(listId, editing, input);
    } catch {
      return this.error.set('השמירה נכשלה. בדקו את החיבור ונסו שוב.');
    } finally {
      this.busy.set(false);
    }
    if (this.apply(result, this.error)) this.resetForm();
  }

  protected startEdit(id: string): void {
    const person = this.selected()?.participants.find((p) => p.id === id);
    if (!person) return;
    this.editingId.set(id);
    this.confirmingDelete.set(undefined);
    this.error.set('');
    this.name.set(person.name);
    this.phone.set(this.display(person.phone));
  }

  protected cancelEdit(): void {
    this.error.set('');
    this.resetForm();
  }

  protected askDelete(id: string): void {
    this.confirmingDelete.set(id);
  }

  protected cancelDelete(): void {
    this.confirmingDelete.set(undefined);
  }

  protected async confirmDelete(): Promise<void> {
    const listId = this.selectedId();
    const id = this.confirmingDelete();
    if (!listId || id === undefined) return;
    this.confirmingDelete.set(undefined);
    const result = await this.gateway.deleteListParticipant(listId, id);
    if (this.apply(result, this.error) && this.editingId() === id) this.resetForm();
  }

  /** Step 1+2: read the chosen file and build the report. Nothing is saved yet. */
  protected async chooseFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const list = this.selected();
    if (!file || !list) return;
    this.clearImport();
    try {
      const rows = await readImportRows(file);
      if (rows.length === 0) return this.importError.set('לא נמצאו שורות בקובץ.');
      this.report.set(
        buildImportReport(
          rows,
          list.participants.map((p) => p.phone),
        ),
      );
    } catch {
      this.importError.set('לא ניתן לקרוא את הקובץ. בחרו קובץ CSV או Excel (xlsx) תקין.');
    }
    input.value = '';
  }

  /** Step 3: save only the accepted rows, through the gateway's bulk method. */
  protected async confirmImport(): Promise<void> {
    const listId = this.selectedId();
    const report = this.report();
    if (!listId || !report || report.acceptedCount === 0) return;
    this.busy.set(true);
    this.importError.set('');
    let result: ImportParticipantsResult;
    try {
      result = await this.gateway.importListParticipants(
        listId,
        report.accepted.map(({ name, phone }) => ({ name, phone })),
      );
    } catch {
      return this.importError.set('הייבוא נכשל. בדקו את החיבור ונסו שוב.');
    } finally {
      this.busy.set(false);
    }
    if (!result.ok) return this.importError.set(LIST_MESSAGES[result.error]);
    this.lists.update((all) => all.map((l) => (l.id === result.list.id ? result.list : l)));
    this.report.set(undefined);
    this.importDone.set(`נוספו ${result.added} משתתפים לרשימה.`);
  }

  protected cancelImport(): void {
    this.clearImport();
  }

  private clearImport(): void {
    this.report.set(undefined);
    this.importError.set('');
    this.importDone.set('');
  }

  /** Stores the returned list, or shows the Hebrew reason. Returns whether it succeeded. */
  private apply(result: ParticipantListResult, errorSignal: { set(v: string): void }): boolean {
    if (!result.ok) {
      errorSignal.set(LIST_MESSAGES[result.error]);
      return false;
    }
    this.lists.update((all) => all.map((l) => (l.id === result.list.id ? result.list : l)));
    return true;
  }

  private resetForm(): void {
    this.editingId.set(undefined);
    this.name.set('');
    this.phone.set('');
  }
}
