/**
 * The only door from the server to the client's pure domain code (no copies). Server code imports
 * from here; `npm run lint:arch` rejects any other import that leaves trivia-server.
 */
export * from '../../../trivia-game/src/app/core/domain/answer-channel';
export * from '../../../trivia-game/src/app/core/domain/auth-rules';
export * from '../../../trivia-game/src/app/core/domain/copy-title';
export * from '../../../trivia-game/src/app/core/domain/demo-game';
export * from '../../../trivia-game/src/app/core/domain/game-core';
export * from '../../../trivia-game/src/app/core/domain/game-rules';
export * from '../../../trivia-game/src/app/core/domain/model';
export * from '../../../trivia-game/src/app/core/domain/participant-event';
export * from '../../../trivia-game/src/app/core/domain/participant-input';
export * from '../../../trivia-game/src/app/core/domain/phone-number';
export * from '../../../trivia-game/src/app/core/domain/player-identity';
export * from '../../../trivia-game/src/app/core/domain/question-bank';
export * from '../../../trivia-game/src/app/core/domain/question-image';
export * from '../../../trivia-game/src/app/core/domain/question-validation';
export * from '../../../trivia-game/src/app/core/domain/question-video';
export * from '../../../trivia-game/src/app/core/domain/roster-rules';
