import { createLinkedChannels } from '../testing/linked-answer-channels';
import { MockDataGateway } from '../data/mock-data-gateway';
import { GameCore } from './game-core';
import { ChannelMessage } from './answer-channel';
import { PublicState } from './model';

const QUESTION = {
  text: 'מהי בירת צרפת?',
  answers: [
    { text: 'פריז', correct: true },
    { text: 'רומא', correct: false },
  ],
  seconds: 15,
};

async function organizerWithList() {
  const gateway = new MockDataGateway();
  await gateway.signUp('dana@example.com', 'sandwich-42');
  const list = await gateway.createParticipantList('חברי המועדון');
  if (!list.ok) throw new Error('setup');
  await gateway.addListParticipant(list.list.id, { name: 'דנה כהן', phone: '050-1234567' });
  await gateway.addListParticipant(list.list.id, { name: 'יוסי לוי', phone: '052-7654321' });
  return { gateway, listId: list.list.id };
}

async function newGame(gateway: MockDataGateway, title = 'ערב חידון') {
  const created = await gateway.createGame({ title, gameNumber: '03-555-0199' });
  if (!created.ok) throw new Error('setup');
  await gateway.addQuestion(created.game.id, QUESTION);
  return created.game.id;
}

/** Hosts the organizer's game on a linked channel pair and returns a phone-side handle. */
async function host(gateway: MockDataGateway, gameId: string) {
  const game = await gateway.getPlayableGame(gameId);
  if (!game) throw new Error('not playable');
  const [hostEnd, phoneEnd] = createLinkedChannels();
  const core = new GameCore(game, hostEnd);
  const received: ChannelMessage[] = [];
  phoneEnd.subscribe((m) => received.push(m));
  const lastState = () => received.filter((m) => m.type === 'state').at(-1)?.state as PublicState;
  return { game, core, phoneEnd, received, lastState };
}

describe('game roster through the data gateway and the answer channel', () => {
  it('attaches a saved list to a game, so the playable game carries its participants', async () => {
    const { gateway, listId } = await organizerWithList();
    const gameId = await newGame(gateway);
    const attached = await gateway.attachListToGame(gameId, listId);
    expect(attached.ok).toBe(true);
    const playable = await gateway.getPlayableGame(gameId);
    expect(playable?.participants.map((p) => [p.name, p.phone])).toEqual([
      ['דנה כהן', '+972501234567'],
      ['יוסי לוי', '+972527654321'],
    ]);
  });

  it('a known caller joins with room code and phone (any format) and appears with the roster name', async () => {
    const { gateway, listId } = await organizerWithList();
    const gameId = await newGame(gateway);
    await gateway.attachListToGame(gameId, listId);
    const { game, phoneEnd, received, lastState } = await host(gateway, gameId);

    phoneEnd.send({ type: 'join', roomCode: game.roomCode, phone: '+972 50-123-4567' });

    expect(lastState().joined).toEqual(['דנה כהן']);
    expect(lastState().roster.find((r) => r.name === 'דנה כהן')?.joined).toBe(true);
    expect(received).toContainEqual({ type: 'joined', phone: '+972501234567', name: 'דנה כהן' });
  });

  it('the same saved list serves a second game, and the two games stay independent', async () => {
    const { gateway, listId } = await organizerWithList();
    const first = await newGame(gateway, 'משחק ראשון');
    const second = await newGame(gateway, 'משחק שני');
    await gateway.attachListToGame(first, listId);
    await gateway.attachListToGame(second, listId);
    await gateway.addGameParticipant(second, { name: 'נועה', phone: '054-7778899' });

    const a = await host(gateway, first);
    const b = await host(gateway, second);
    b.phoneEnd.send({ type: 'join', roomCode: b.game.roomCode, phone: '0527654321' });
    b.phoneEnd.send({ type: 'join', roomCode: b.game.roomCode, phone: '0547778899' });

    expect(b.lastState().joined).toEqual(['יוסי לוי', 'נועה']);
    expect(a.game.participants.map((p) => p.name)).toEqual(['דנה כהן', 'יוסי לוי']);
    expect((await gateway.listParticipantLists())[0].participants.length).toBe(2);
  });

  it('rejects a phone that is not on the roster, without joining anyone or crashing', async () => {
    const { gateway, listId } = await organizerWithList();
    const gameId = await newGame(gateway);
    await gateway.attachListToGame(gameId, listId);
    const { game, phoneEnd, received, lastState } = await host(gateway, gameId);

    phoneEnd.send({ type: 'join', roomCode: game.roomCode, phone: '050-9999999' });
    phoneEnd.send({ type: 'join', roomCode: game.roomCode, phone: 'not a phone' });

    expect(received).toContainEqual({
      type: 'rejected',
      phone: '+972509999999',
      reason: 'unknown-phone',
    });
    expect(received).toContainEqual({
      type: 'rejected',
      phone: 'not a phone',
      reason: 'invalid-phone',
    });
    expect(received.some((m) => m.type === 'joined')).toBe(false);
    // Ticket 15: the unknown number now waits as a pending caller, but nobody is on the line.
    expect(lastState()?.joined ?? []).toEqual([]);
    expect(lastState()?.unknownCallers).toEqual(['+972509999999']);
  });

  it('keeps the existing join by name and room code working', async () => {
    const { gateway, listId } = await organizerWithList();
    const gameId = await newGame(gateway);
    await gateway.attachListToGame(gameId, listId);
    const { game, phoneEnd, lastState } = await host(gateway, gameId);

    phoneEnd.send({ type: 'join', roomCode: game.roomCode, name: 'אורח' });

    expect(lastState().joined).toEqual(['אורח']);
  });

  it('adds a participant directly to the game, validating and de-duplicating by phone', async () => {
    const { gateway } = await organizerWithList();
    const gameId = await newGame(gateway);
    const added = await gateway.addGameParticipant(gameId, {
      name: ' נועה ',
      phone: '054-777-8899',
    });
    expect(added.ok && added.game.participants).toEqual([{ name: 'נועה', phone: '+972547778899' }]);
    expect(
      await gateway.addGameParticipant(gameId, { name: 'אחרת', phone: '+972547778899' }),
    ).toEqual({ ok: false, error: 'duplicate-phone' });
    expect(await gateway.addGameParticipant(gameId, { name: 'x', phone: 'abc' })).toEqual({
      ok: false,
      error: 'invalid-phone',
    });
    expect(await gateway.addGameParticipant(gameId, { name: ' ', phone: '0501111111' })).toEqual({
      ok: false,
      error: 'name-required',
    });
    expect((await gateway.listGames())[0].participants.length).toBe(1);
  });

  it('keeps rosters private to the organizer who owns the game', async () => {
    const { gateway, listId } = await organizerWithList();
    const gameId = await newGame(gateway);
    await gateway.logout();
    expect(await gateway.attachListToGame(gameId, listId)).toEqual({
      ok: false,
      error: 'not-signed-in',
    });
    await gateway.signUp('other@example.com', 'sandwich-42');
    expect(await gateway.attachListToGame(gameId, listId)).toEqual({
      ok: false,
      error: 'not-found',
    });
    expect(await gateway.addGameParticipant(gameId, { name: 'x', phone: '0501111111' })).toEqual({
      ok: false,
      error: 'not-found',
    });
  });
});
