import { MAX_GAME_PARTICIPANTS } from '../domain/roster-rules';
import { MockDataGateway } from './mock-data-gateway';

const phone = (i: number): string => `050${String(i).padStart(7, '0')}`;

describe('roster size in the mock gateway', () => {
  it('refuses to pass the limit, by one participant or by a list', async () => {
    const gateway = new MockDataGateway();
    await gateway.signUp('dana@example.com', 'sandwich-42');
    const game = await gateway.createGame({ title: 't', gameNumber: '03-555-0199' });
    const list = await gateway.createParticipantList('l');
    if (!game.ok || !list.ok) throw new Error('setup');
    const entries = Array.from({ length: MAX_GAME_PARTICIPANTS + 1 }, (_, i) => ({
      name: 'a',
      phone: phone(i),
    }));
    await gateway.importListParticipants(list.list.id, entries);

    const full = { ok: false, error: 'roster-full' };
    expect(await gateway.attachListToGame(game.game.id, list.list.id)).toEqual(full);
    expect((await gateway.listGames())[0].participants).toEqual([]);

    for (const entry of entries.slice(0, MAX_GAME_PARTICIPANTS)) {
      await gateway.addGameParticipant(game.game.id, entry);
    }
    expect(await gateway.addGameParticipant(game.game.id, entries.at(-1)!)).toEqual(full);
  });
});
