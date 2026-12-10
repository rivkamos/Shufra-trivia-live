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
  Organizer,
  OrganizerGame,
  ParticipantInput,
  ParticipantList,
  ParticipantListResult,
} from '../domain/model';
import { API_URL } from '../tokens';
import { DataGateway } from './data-gateway';

export class NotImplementedError extends Error {
  constructor(method: keyof DataGateway, issue?: number) {
    const when = issue ? ` (issue ${issue})` : '';
    super(`${method} is not implemented against the server yet${when}`);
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

  private pending(method: keyof DataGateway, issue?: number): Promise<never> {
    return Promise.reject(new NotImplementedError(method, issue));
  }

  loginWithGoogle(): Promise<AuthResult> {
    return this.pending('loginWithGoogle');
  }

  getGame(): Promise<Game> {
    return this.pending('getGame', 24);
  }
  createGame(): Promise<CreateGameResult> {
    return this.pending('createGame', 24);
  }
  listGames(): Promise<OrganizerGame[]> {
    return this.pending('listGames', 24);
  }
  addQuestion(): Promise<AddQuestionResult> {
    return this.pending('addQuestion', 24);
  }
  updateQuestion(): Promise<AddQuestionResult> {
    return this.pending('updateQuestion', 24);
  }
  deleteQuestion(): Promise<AddQuestionResult> {
    return this.pending('deleteQuestion', 24);
  }
  moveQuestion(): Promise<AddQuestionResult> {
    return this.pending('moveQuestion', 24);
  }
  getPlayableGame(): Promise<Game | undefined> {
    return this.pending('getPlayableGame', 24);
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

  attachListToGame(): Promise<GameRosterResult> {
    return this.pending('attachListToGame', 26);
  }
  addGameParticipant(): Promise<GameRosterResult> {
    return this.pending('addGameParticipant', 26);
  }

  // No ticket covers these yet.
  duplicateGame(): Promise<CreateGameResult> {
    return this.pending('duplicateGame');
  }
  saveQuestionToBank(): Promise<BankResult> {
    return this.pending('saveQuestionToBank');
  }
  listBankQuestions(): Promise<BankQuestion[]> {
    return this.pending('listBankQuestions');
  }
  importFromBank(): Promise<BankImportResult> {
    return this.pending('importFromBank');
  }
  updateGameParticipant(): Promise<GameRosterResult> {
    return this.pending('updateGameParticipant');
  }
  removeGameParticipant(): Promise<GameRosterResult> {
    return this.pending('removeGameParticipant');
  }
}
