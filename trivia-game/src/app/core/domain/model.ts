/** A participant defined ahead of time by the host (name + phone). */
export interface Participant {
  name: string;
  phone: string;
}

export interface Question {
  /** Stable within a stored game, so live edits can tell played questions from upcoming ones. */
  id?: string;
  text: string;
  /** 2–4 options. Option i is dialed/pressed as key i+1. */
  options: string[];
  /** Zero-based index of the correct option. */
  correctIndex: number;
  /** Per-question answering time in seconds. Missing means the game default. */
  seconds?: number;
  /** Opaque image reference. Phase A: a small raster data URL. Phase B: a URL from real storage. */
  imageUrl?: string;
  /** Opaque video reference: the organizer's pasted link (YouTube or Vimeo), validated by the gateway. Never used as an iframe src directly. */
  videoUrl?: string;
}

export interface Game {
  id: string;
  title: string;
  /** The number participants dial (display only in the skeleton). */
  gameNumber: string;
  /** Code for the secondary, browser-based join channel. */
  roomCode: string;
  participants: Participant[];
  question: Question;
  /** Optional later questions, played in order after `question` (minimal multi-question extension). */
  followUpQuestions?: Question[];
}

/**
 * 'preview': a video question is on the projector, answers not open yet and no timer.
 * 'closed': answering is over (timer ended), correct answer revealed, board not yet shown.
 */
export type Phase = 'lobby' | 'preview' | 'question' | 'closed' | 'board' | 'finished';

export interface LeaderboardRow {
  rank: number;
  /** The player's identity; names may repeat. */
  id: string;
  name: string;
  score: number;
}

export interface RosterRow extends Participant {
  joined: boolean;
  /** The id this entry plays under, matching its leaderboard row. */
  playerId: string;
}

/** What phones and the board are allowed to see. Never leaks the answer before the board phase. */
export interface PublicState {
  phase: Phase;
  /** Zero-based position of the current question; a change means a new question. */
  questionIndex: number;
  title: string;
  gameNumber: string;
  roomCode: string;
  roster: RosterRow[];
  /** Everyone who joined, roster members or not, in join order. */
  joined: string[];
  /** Callers whose phone is not in the roster, waiting for the host to assign or ignore them (normalized phones). */
  unknownCallers: string[];
  question?: { text: string; options: string[]; imageUrl?: string; videoUrl?: string };
  /** Revealed only once the question is closed ('closed' and 'board' phases). */
  correctIndex?: number;
  /** Question timer: length in seconds and the epoch ms at which answering closes. */
  durationSeconds?: number;
  endsAt?: number;
  answeredCount: number;
  leaderboard: LeaderboardRow[];
  /** True when another question follows the current one. */
  hasNext: boolean;
  /** Top places (rank 1-3, ties included, score above zero) once the game is finished; empty before. */
  winners: LeaderboardRow[];
}

/** A signed-in organizer. Never carries the password or its hash. */
export interface Organizer {
  email: string;
}

/** Failure reasons the UI turns into Hebrew messages. */
/** 'too-many-attempts' comes from the server's login rate limit; the mock never reports it. */
export type AuthError =
  'duplicate-email' | 'invalid-credentials' | 'invalid-input' | 'too-many-attempts';

export type AuthResult = { ok: true; organizer: Organizer } | { ok: false; error: AuthError };

/** A game as the organizer builds it: questions may be missing, so it cannot be played yet. */
export interface OrganizerGame {
  id: string;
  title: string;
  gameNumber: string;
  roomCode: string;
  questions: Question[];
  /** The game's roster: who may join by phone. Phones are stored normalized. */
  participants: Participant[];
}

export interface NewGameInput {
  title: string;
  gameNumber: string;
}

export interface AnswerInput {
  text: string;
  correct: boolean;
}

/** A question as typed in the builder, before validation. */
export interface QuestionInput {
  text: string;
  answers: AnswerInput[];
  seconds: number;
  /** Image reference to keep or set; undefined means no image (so an edit that omits it removes it). */
  imageUrl?: string;
  /** Video link to keep or set; undefined means no video (so an edit that omits it removes it). */
  videoUrl?: string;
}

export type GameError =
  | 'not-signed-in'
  | 'title-required'
  | 'title-too-long'
  | 'invalid-phone'
  | 'not-found'
  | 'too-many-games'
  | 'no-free-room-code';

export type QuestionError =
  | 'not-signed-in'
  | 'not-found'
  | 'text-required'
  | 'text-too-long'
  | 'too-many-questions'
  | 'too-few-answers'
  | 'too-many-answers'
  | 'no-correct-answer'
  | 'multiple-correct-answers'
  | 'invalid-timer'
  | 'invalid-image'
  | 'invalid-video';

/** A person in an organizer's participant list. `phone` is stored normalized (see normalizePhone). */
export interface ListParticipant {
  id: string;
  name: string;
  phone: string;
}

/** A reusable list of participants in the organizer's account, independent of any game. */
export interface ParticipantList {
  id: string;
  name: string;
  participants: ListParticipant[];
}

export interface ParticipantInput {
  name: string;
  phone: string;
}

export type ParticipantListError =
  | 'not-signed-in'
  | 'not-found'
  | 'list-name-required'
  | 'list-name-too-long'
  | 'list-full'
  | 'name-required'
  | 'name-too-long'
  | 'invalid-phone'
  | 'duplicate-phone';

export type ParticipantListResult =
  { ok: true; list: ParticipantList } | { ok: false; error: ParticipantListError };

export type GameRosterError =
  | 'not-signed-in'
  | 'not-found'
  | 'name-required'
  | 'name-too-long'
  | 'invalid-phone'
  | 'duplicate-phone'
  | 'roster-full';
export type GameRosterResult =
  { ok: true; game: OrganizerGame } | { ok: false; error: GameRosterError };

export type CreateGameResult = { ok: true; game: OrganizerGame } | { ok: false; error: GameError };
export type AddQuestionResult =
  { ok: true; game: OrganizerGame } | { ok: false; error: QuestionError };

/** Outcome of a bulk import: the updated list plus how many entries were stored or skipped. */
export type ImportParticipantsResult =
  | { ok: true; list: ParticipantList; added: number; skipped: number }
  | { ok: false; error: ParticipantListError };

/** A question kept in the organizer's personal bank, a copy independent of any game. */
export interface BankQuestion {
  id: string;
  question: Question;
}

export type BankError = 'not-signed-in' | 'not-found' | 'bank-full' | 'too-many-questions';
export type BankResult = { ok: true; bank: BankQuestion[] } | { ok: false; error: BankError };
export type BankImportResult = { ok: true; game: OrganizerGame } | { ok: false; error: BankError };
