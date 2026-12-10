import { ApplicationConfig, inject, provideBrowserGlobalErrorListeners } from '@angular/core';
import { PreloadAllModules, provideRouter, withPreloading } from '@angular/router';
import { routes } from './app.routes';
import { ANSWER_CHANNEL, AUTH_API_URL } from './core/tokens';
import { BroadcastAnswerChannel } from './core/data/broadcast-answer-channel';
import { DataGateway } from './core/data/data-gateway';
import { GoogleAuthDataGateway } from './core/data/google-auth-data-gateway';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withPreloading(PreloadAllModules)),
    { provide: DataGateway, useFactory: () => new GoogleAuthDataGateway(inject(AUTH_API_URL)) },
    { provide: ANSWER_CHANNEL, useFactory: () => new BroadcastAnswerChannel() },
  ],
};
