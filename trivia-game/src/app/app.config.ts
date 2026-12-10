import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  PreloadAllModules,
  provideRouter,
  withPreloading,
  withRouterConfig,
} from '@angular/router';
import { routes } from './app.routes';
import { ANSWER_CHANNEL } from './core/tokens';
import { BroadcastAnswerChannel } from './core/data/broadcast-answer-channel';
import { provideDataGateway } from './core/data/provide-data-gateway';
import { environment } from '../environments/environment';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withPreloading(PreloadAllModules),
      // A refused Back (leaving a running game) must restore the history position, not rewrite it.
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
    ),
    provideDataGateway(environment.dataGateway, environment.apiUrl),
    { provide: ANSWER_CHANNEL, useFactory: () => new BroadcastAnswerChannel() },
  ],
};
