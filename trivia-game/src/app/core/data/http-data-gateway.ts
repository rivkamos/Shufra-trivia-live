import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import {
  AddQuestionResult,
  AuthResult,
  BankImportResult,
  BankQuestion,
  BankResult,
  CreateGameResult,
  Game,
  GameRosterResult,
  ImportParticipantsResult,
  NewGameInput,
  Organizer,
  OrganizerGame,
  ParticipantInput,
  ParticipantList,
  ParticipantListResult,
  QuestionInput,
} from '../domain/model';
import { API_URL } from '../tokens';
import { DataGateway } from './data-gateway';

export class NotImplementedError extends Error {
  constructor(method: keyof DataGateway) {
    super(`${method} is not available against the server`);
    this.name = 'NotImplementedError';
  }
}

/** The data gateway over trivia-server. The session lives in an HttpOnly cookie, not here. */
@Injectable()
export class HttpDataGateway extends DataGateway {
  /** The server has no OAuth, so the UI offers no Google button. */
  override readonly supportsGoogleLogin = false;

  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);

  signUp(email: string, password: string): Promise<AuthResult> {
    return this.send(this.http.post<AuthResult>(`${this.api}/auth/signup`, { email, password }));
  }

  login(email: string, password: string): Promise<AuthResult> {
    return this.send(this.http.post<AuthResult>(`${this.api}/auth/login`, { email, password }));
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.http.post(`${this.api}/auth/logout`, null));
  }

  async currentOrganizer(): Promise<Organizer | undefined> {
    try {
      const me = await firstValueFrom(
        this.http.get<{ organizer: Organizer }>(`${this.api}/auth/me`),
      );
      return me.organizer;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) return undefined;
      throw error;
    }
  }

  async getGame(): Promise<Game> {
    return (await firstValueFrom(this.http.get<{ game: Game }>(`${this.api}/demo-game`))).game;
  }

  createGame(input: NewGameInput): Promise<CreateGameResult> {
    return this.send(this.http.post<CreateGameResult>(`${this.api}/games`, input));
  }

  async listGames(): Promise<OrganizerGame[]> {
    const found = await this.read<{ games: OrganizerGame[] }>('/games');
    return found?.games ?? [];
  }

  duplicateGame(gameId: string): Promise<CreateGameResult> {
    return this.send(this.http.post<CreateGameResult>(`${this.gameUrl(gameId)}/duplicate`, null));
  }

  addQuestion(gameId: string, input: QuestionInput): Promise<AddQuestionResult> {
    const url = `${this.gameUrl(gameId)}/questions`;
    return this.send(this.http.post<AddQuestionResult>(url, input));
  }

  updateQuestion(gameId: string, index: number, input: QuestionInput): Promise<AddQuestionResult> {
    const url = `${this.gameUrl(gameId)}/questions/${index}`;
    return this.send(this.http.put<AddQuestionResult>(url, input));
  }

  deleteQuestion(gameId: string, index: number): Promise<AddQuestionResult> {
    const url = `${this.gameUrl(gameId)}/questions/${index}`;
    return this.send(this.http.delete<AddQuestionResult>(url));
  }

  moveQuestion(
    gameId: string,
    index: number,
    direction: 'up' | 'down',
  ): Promise<AddQuestionResult> {
    const url = `${this.gameUrl(gameId)}/questions/${index}/move`;
    return this.send(this.http.post<AddQuestionResult>(url, { direction }));
  }

  async getPlayableGame(gameId: string): Promise<Game | undefined> {
    const found = await this.read<{ game: Game }>(`/games/${encodeURIComponent(gameId)}/playable`);
    return found?.game;
  }

  saveQuestionToBank(gameId: string, index: number): Promise<BankResult> {
    const url = `${this.gameUrl(gameId)}/questions/${index}/bank`;
    return this.send(this.http.post<BankResult>(url, null));
  }

  async listBankQuestions(): Promise<BankQuestion[]> {
    const found = await this.read<{ bank: BankQuestion[] }>('/question-bank');
    return found?.bank ?? [];
  }

  importFromBank(gameId: string, bankIds: string[]): Promise<BankImportResult> {
    const url = `${this.gameUrl(gameId)}/import-from-bank`;
    return this.send(this.http.post<BankImportResult>(url, { bankIds }));
  }

  private gameUrl(gameId: string): string {
    return `${this.api}/games/${encodeURIComponent(gameId)}`;
  }

  /** Undefined when signed out or not found: reading then gives nothing, as in the mock. */
  private async read<T>(path: string): Promise<T | undefined> {
    try {
      return await firstValueFrom(this.http.get<T>(`${this.api}${path}`));
    } catch (error) {
      if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 404)) {
        return undefined;
      }
      throw error;
    }
  }

  /**
   * The server answers a refusal with a 4xx whose body is the result type's { ok: false, error },
   * so that body is the result. Anything else (offline, 5xx) rejects.
   */
  private async send<T>(request: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(request);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status < 500 && error.error?.ok === false) {
        return error.error as T;
      }
      throw error;
    }
  }

  loginWithGoogle(): Promise<AuthResult> {
    return Promise.reject(new NotImplementedError('loginWithGoogle'));
  }

  createParticipantList(name: string): Promise<ParticipantListResult> {
    return this.send(this.http.post<ParticipantListResult>(this.listsUrl(), { name }));
  }

  async listParticipantLists(): Promise<ParticipantList[]> {
    try {
      return await firstValueFrom(this.http.get<ParticipantList[]>(this.listsUrl()));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) return [];
      throw error;
    }
  }

  addListParticipant(listId: string, input: ParticipantInput): Promise<ParticipantListResult> {
    const url = this.listsUrl(listId, 'participants');
    return this.send(this.http.post<ParticipantListResult>(url, input));
  }

  updateListParticipant(
    listId: string,
    participantId: string,
    input: ParticipantInput,
  ): Promise<ParticipantListResult> {
    const url = this.listsUrl(listId, 'participants', participantId);
    return this.send(this.http.put<ParticipantListResult>(url, input));
  }

  deleteListParticipant(listId: string, participantId: string): Promise<ParticipantListResult> {
    const url = this.listsUrl(listId, 'participants', participantId);
    return this.send(this.http.delete<ParticipantListResult>(url));
  }

  importListParticipants(
    listId: string,
    entries: ParticipantInput[],
  ): Promise<ImportParticipantsResult> {
    const url = this.listsUrl(listId, 'import');
    return this.send(this.http.post<ImportParticipantsResult>(url, { entries }));
  }

  private listsUrl(...path: string[]): string {
    return [this.api, 'participant-lists', ...path.map(encodeURIComponent)].join('/');
  }

  attachListToGame(gameId: string, listId: string): Promise<GameRosterResult> {
    const url = `${this.gameUrl(gameId)}/participants/from-list`;
    return this.send(this.http.post<GameRosterResult>(url, { listId }));
  }

  addGameParticipant(gameId: string, input: ParticipantInput): Promise<GameRosterResult> {
    const url = `${this.gameUrl(gameId)}/participants`;
    return this.send(this.http.post<GameRosterResult>(url, input));
  }

  // The phone goes in the body: URLs end up in access logs.
  updateGameParticipant(
    gameId: string,
    phone: string,
    input: ParticipantInput,
  ): Promise<GameRosterResult> {
    const url = `${this.gameUrl(gameId)}/participants`;
    const body = { currentPhone: phone, ...input };
    return this.send(this.http.put<GameRosterResult>(url, body));
  }

  removeGameParticipant(gameId: string, phone: string): Promise<GameRosterResult> {
    const url = `${this.gameUrl(gameId)}/participants/remove`;
    return this.send(this.http.post<GameRosterResult>(url, { phone }));
  }
}
