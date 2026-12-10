import { InjectionToken } from '@angular/core';
import { AnswerChannel } from './domain/answer-channel';

export const ANSWER_CHANNEL = new InjectionToken<AnswerChannel>('ANSWER_CHANNEL');

/** Base path of the server's auth routes: same origin as the client (see proxy.conf.json). */
export const AUTH_API_URL = new InjectionToken<string>('AUTH_API_URL', {
  factory: () => '/api/auth',
});
