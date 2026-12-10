import { ParticipantEvent } from './answer-channel';

/** Whether a message from another window really is a well-formed participant event. */
export function isParticipantEvent(message: unknown): message is ParticipantEvent {
  if (typeof message !== 'object' || message === null) return false;
  const m = message as Record<string, unknown>;
  const { name, phone } = m;
  const identified =
    (typeof phone === 'string' || typeof name === 'string') &&
    [name, phone].every((v) => v === undefined || typeof v === 'string');
  if (m['type'] === 'join') return typeof m['roomCode'] === 'string' && identified;
  if (m['type'] === 'answer') return typeof m['option'] === 'number' && identified;
  return m['type'] === 'sync' && typeof m['roomCode'] === 'string';
}
