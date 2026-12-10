import { InjectionToken } from '@angular/core';
import { AnswerChannel } from './domain/answer-channel';

export const ANSWER_CHANNEL = new InjectionToken<AnswerChannel>('ANSWER_CHANNEL');

/** Base URL of the server's API, without a trailing slash. */
export const API_URL = new InjectionToken<string>('API_URL');

/** Leaves the app for another page; a token so that tests can watch instead. */
export const PAGE_NAVIGATION = new InjectionToken<(url: string) => void>('PAGE_NAVIGATION', {
  factory: () => (url) => location.assign(url),
});
