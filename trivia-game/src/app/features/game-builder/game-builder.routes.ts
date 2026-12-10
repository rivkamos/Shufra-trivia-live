import { Routes } from '@angular/router';
import { CanvasImageDownscaler, ImageDownscaler } from './data/image-downscaler';
import { MockQuestionGenerator } from './data/mock-question-generator';
import { QuestionGenerator } from './domain/question-suggestions';

/** Edits one game: questions, media and roster. Reads the :id param of the parent route. */
export const GAME_BUILDER_ROUTES: Routes = [
  {
    path: '',
    // Feature-scoped bindings of abstractions to their phase A implementations.
    providers: [
      { provide: ImageDownscaler, useClass: CanvasImageDownscaler },
      { provide: QuestionGenerator, useClass: MockQuestionGenerator },
    ],
    loadComponent: () => import('./ui/game-builder.component').then((m) => m.GameBuilder),
  },
];
