import {
  checkListName,
  checkParticipant,
  MAX_LIST_SIZE,
  type ImportParticipantsResult,
  type ParticipantInput,
  type ParticipantList,
  type ParticipantListResult,
} from '../../../core/client-domain';
import type { ParticipantListRepository } from './participant-list-repository';

const NOT_FOUND = { ok: false, error: 'not-found' } as const;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Postgres text cannot hold NUL. */
const text = (value: unknown): string =>
  typeof value === 'string' ? value.replaceAll('\u0000', '') : '';

/** What a request sent, as input for the shared check. Anything that is not text is missing. */
function inputFrom(raw: unknown): ParticipantInput {
  const { name, phone } = (raw ?? {}) as { name?: unknown; phone?: unknown };
  return { name: text(name), phone: text(phone) };
}

/** The organizer's participant lists, with the semantics of the client's MockDataGateway. */
export class ParticipantLists {
  constructor(private readonly repository: ParticipantListRepository) {}

  async create(ownerId: string, rawName: unknown): Promise<ParticipantListResult> {
    const checked = checkListName(text(rawName));
    if (!checked.ok) return checked;
    return { ok: true, list: await this.repository.create(ownerId, checked.value) };
  }

  all(ownerId: string): Promise<ParticipantList[]> {
    return this.repository.all(ownerId);
  }

  async add(ownerId: string, listId: string, raw: unknown): Promise<ParticipantListResult> {
    if (!(await this.find(ownerId, listId))) return NOT_FOUND;
    const checked = checkParticipant(inputFrom(raw));
    if (!checked.ok) return checked;
    const added = await this.insert(ownerId, listId, [checked.value]);
    const result = await this.current(ownerId, listId);
    if (added || !result.ok) return result;
    const known = result.list.participants.some((p) => p.phone === checked.value.phone);
    return { ok: false, error: known ? 'duplicate-phone' : 'list-full' };
  }

  async update(
    ownerId: string,
    listId: string,
    participantId: string,
    raw: unknown,
  ): Promise<ParticipantListResult> {
    if (!(await this.has(ownerId, listId, participantId))) return NOT_FOUND;
    const checked = checkParticipant(inputFrom(raw));
    if (!checked.ok) return checked;
    const updated = await this.repository.update(ownerId, listId, participantId, checked.value);
    return updated ? this.current(ownerId, listId) : { ok: false, error: 'duplicate-phone' };
  }

  async delete(
    ownerId: string,
    listId: string,
    participantId: string,
  ): Promise<ParticipantListResult> {
    if (!(await this.has(ownerId, listId, participantId))) return NOT_FOUND;
    await this.repository.delete(ownerId, listId, participantId);
    return this.current(ownerId, listId);
  }

  /** Invalid and duplicate entries, and those a full list has no room for, are skipped. */
  async import(
    ownerId: string,
    listId: string,
    entries: readonly unknown[],
  ): Promise<ImportParticipantsResult> {
    if (!(await this.find(ownerId, listId))) return NOT_FOUND;
    const people = entries.flatMap((entry) => {
      const checked = checkParticipant(inputFrom(entry));
      return checked.ok ? [checked.value] : [];
    });
    const added = await this.insert(ownerId, listId, people);
    const result = await this.current(ownerId, listId);
    return result.ok ? { ...result, added, skipped: entries.length - added } : result;
  }

  private insert(ownerId: string, listId: string, people: ParticipantInput[]): Promise<number> {
    return this.repository.insert(ownerId, listId, people, MAX_LIST_SIZE);
  }

  private async find(ownerId: string, listId: string): Promise<ParticipantList | undefined> {
    return ID.test(listId) ? this.repository.find(ownerId, listId) : undefined;
  }

  private async has(ownerId: string, listId: string, participantId: string): Promise<boolean> {
    const list = await this.find(ownerId, listId);
    return !!list?.participants.some((p) => p.id === participantId);
  }

  private async current(ownerId: string, listId: string): Promise<ParticipantListResult> {
    const list = await this.repository.find(ownerId, listId);
    return list ? { ok: true, list } : NOT_FOUND;
  }
}
