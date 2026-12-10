import { InjectionToken } from '@angular/core';
import { AnswerChannel } from './domain/answer-channel';

export const ANSWER_CHANNEL = new InjectionToken<AnswerChannel>('ANSWER_CHANNEL');
