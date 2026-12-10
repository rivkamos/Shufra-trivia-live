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
import { DataGateway } from './core/data/data-gateway';
import { MockDataGateway } from './core/data/mock-data-gateway';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withPreloading(PreloadAllModules),
      // A refused Back (leaving a running game) must restore the history position, not rewrite it.
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
    ),
    { provide: DataGateway, useClass: MockDataGateway },
    { provide: ANSWER_CHANNEL, useFactory: () => new BroadcastAnswerChannel() },
  ],
};
