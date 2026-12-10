import type { ParticipantInput, ParticipantList } from '../../../core/client-domain';

/**
 * Every call is scoped to the owner: another organizer's list behaves as one that does not exist.
 * Ids must be well formed. Participants arrive already checked and normalized.
 */
export interface ParticipantListRepository {
  create(ownerId: string, name: string): Promise<ParticipantList>;
  /** Oldest first, participants in the order they were added. */
  all(ownerId: string): Promise<ParticipantList[]>;
  find(ownerId: string, listId: string): Promise<ParticipantList | undefined>;
  /**
   * In one transaction, one writer per list at a time. Skips phones already in the list or earlier
   * in `people`, and whatever would take the list past `maxSize`. Returns how many were added.
   */
  insert(
    ownerId: string,
    listId: string,
    people: readonly ParticipantInput[],
    maxSize: number,
  ): Promise<number>;
  /** False when another participant of the list has the phone. */
  update(
    ownerId: string,
    listId: string,
    participantId: string,
    person: ParticipantInput,
  ): Promise<boolean>;
  delete(ownerId: string, listId: string, participantId: string): Promise<void>;
}

export const PARTICIPANT_LISTS = Symbol('PARTICIPANT_LISTS');
