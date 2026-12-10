import { AnswerChannel, ChannelMessage } from '../domain/answer-channel';

/** Two linked in-memory endpoints; each receives only what the other sends. Used by tests. */
export function createLinkedChannels(): [AnswerChannel, AnswerChannel] {
  const handlers: [Set<(m: ChannelMessage) => void>, Set<(m: ChannelMessage) => void>] = [
    new Set(),
    new Set(),
  ];
  const endpoint = (self: 0 | 1): AnswerChannel => ({
    send: (message) => {
      const copy = structuredClone(message);
      handlers[self === 0 ? 1 : 0].forEach((h) => h(copy));
    },
    subscribe: (handler) => {
      handlers[self].add(handler);
      return () => handlers[self].delete(handler);
    },
  });
  return [endpoint(0), endpoint(1)];
}
