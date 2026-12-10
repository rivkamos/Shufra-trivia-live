import { AnswerChannel, ChannelMessage } from '../domain/answer-channel';

/** First implementation: relays messages between tabs of the same browser. */
export class BroadcastAnswerChannel implements AnswerChannel {
  private readonly channel: BroadcastChannel;

  constructor(name = 'trivia-answer-channel') {
    this.channel = new BroadcastChannel(name);
  }

  send(message: ChannelMessage): void {
    this.channel.postMessage(message);
  }

  subscribe(handler: (message: ChannelMessage) => void): () => void {
    const listener = (e: MessageEvent<ChannelMessage>) => handler(e.data);
    this.channel.addEventListener('message', listener);
    return () => this.channel.removeEventListener('message', listener);
  }
}
