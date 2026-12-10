import { Game, GameError, NewGameInput, OrganizerGame } from './model';

/** Digits with optional leading +, spaces, dashes and parentheses; 7-15 digits. */
const CALL_IN_NUMBER = /^\+?(?=(?:\D*\d){7,15}\D*$)[\d\s\-()]+$/;

/** Pure rules for a new game's name and call-in number. */
export function buildNewGame(
  input: NewGameInput,
): { ok: true; value: NewGameInput } | { ok: false; error: GameError } {
  const title = input.title.trim();
  const gameNumber = input.gameNumber.trim();
  if (!title) return { ok: false, error: 'title-required' };
  if (!CALL_IN_NUMBER.test(gameNumber)) return { ok: false, error: 'invalid-phone' };
  return { ok: true, value: { title, gameNumber } };
}

/** A random 4-digit room code. The caller makes sure no other game holds it. */
export function newRoomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/** The game ready to run. Undefined while it has no questions. */
export function toPlayableGame(game: OrganizerGame): Game | undefined {
  const [question, ...followUpQuestions] = game.questions;
  if (!question) return undefined;
  const { id, title, gameNumber, roomCode, participants } = game;
  return { id, title, gameNumber, roomCode, participants, question, followUpQuestions };
}
