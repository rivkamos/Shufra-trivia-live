import { PublicState } from './model';

/**
 * Answer channel: the fixed interface between whatever carries participant
 * input (browser tabs now, a telephony/server backend in phase B) and the game core.
 *
 * Participant → host:
 *   - `join`   { roomCode, phone }  a participant enters the room, identified by the game's roster
 *   - `join`   { roomCode, name }   secondary browser join with a typed name (ticket 01)
 *   - `answer` { name, option }     option is the pressed key, 1..4 (browser join by name: identified by that name)
 *   - `answer` { phone, option }    a keypress from a caller identified by phone (ticket 14); the core
 *                                   resolves the phone to the player, so scoring is identical
 *   - `sync`   { roomCode }         a tool (simulation console) asks the host to re-send its state
 * Host → participants:
 *   - `state`    { state }          public snapshot, sent after every change
 *   - `joined`   { phone, name, playerId? }  reply to a phone join that matched the roster (phone is
 *                                   normalized); `playerId` is sent only when the player's id (as in
 *                                   `state.leaderboard`) is not this phone
 *   - `rejected` { phone, reason }  reply to a phone join that did not match; the phone is as typed
 *                                   when it could not be normalized
 *   - `answer-rejected` { phone, reason }  reply to a phone keypress that was not counted (phone normalized)
 *
 * A phone `answer` may carry a `ref`, echoed in its `answer-rejected`: several devices can press for
 * one number, and each must tell a refusal of its own press from a refusal of another's.
 *
 * Implementations only move messages; they hold no game rules.
 * A channel never echoes a message back to its own sender.
 */
export type ParticipantEvent =
  | { type: 'join'; roomCode: string; name: string; phone?: undefined }
  | { type: 'join'; roomCode: string; phone: string; name?: undefined }
  | { type: 'answer'; name: string; option: number; phone?: undefined }
  | { type: 'answer'; phone: string; option: number; ref?: string; name?: undefined }
  /** A tool (the simulation console, ticket 16) asks the host to re-send its public state; it never changes the game. */
  | { type: 'sync'; roomCode: string };

/**
 * Why a phone join was refused. An 'unknown-phone' caller is also kept pending on the host
 * (`state.unknownCallers`); the host assigns them (they then receive `joined`) or ignores them (silence).
 */
export type JoinRejection = 'unknown-phone' | 'invalid-phone';

/** Why a phone keypress was not counted. 'not-open' covers before the question, a video preview and after the timer. */
export type AnswerRejection = 'not-on-line' | 'not-open' | 'already-answered' | 'invalid-option';

export type HostMessage =
  | { type: 'state'; state: PublicState }
  | { type: 'joined'; phone: string; name: string; playerId?: string }
  | { type: 'rejected'; phone: string; reason: JoinRejection }
  | { type: 'answer-rejected'; phone: string; reason: AnswerRejection; ref?: string };

export type ChannelMessage = ParticipantEvent | HostMessage;

export interface AnswerChannel {
  send(message: ChannelMessage): void;
  /** Returns an unsubscribe function. */
  subscribe(handler: (message: ChannelMessage) => void): () => void;
}
