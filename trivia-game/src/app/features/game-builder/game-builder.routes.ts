import { Routes } from '@angular/router';
import { CanvasImageDownscaler, ImageDownscaler } from './data/image-downscaler';

/** Edits one game: questions, media and roster. Reads the :id param of the parent route. */
export const GAME_BUILDER_ROUTES: Routes = [
  {
    path: '',
    // Feature-scoped binding of the data abstraction to its browser implementation.
    providers: [{ provide: ImageDownscaler, useClass: CanvasImageDownscaler }],
    loadComponent: () => import('./ui/game-builder.component').then((m) => m.GameBuilder),
  },
];
