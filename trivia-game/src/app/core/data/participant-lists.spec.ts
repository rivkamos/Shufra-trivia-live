import { MockDataGateway } from './mock-data-gateway';
import { ParticipantList } from '../domain/model';

async function signedIn() {
  const gateway = new MockDataGateway();
  await gateway.signUp('dana@example.com', 'sandwich-42');
  return gateway;
}

async function withList() {
  const gateway = await signedIn();
  const created = await gateway.createParticipantList('חברי המועדון');
  if (!created.ok) throw new Error('setup');
  return { gateway, listId: created.list.id };
}

const shape = (list: ParticipantList) => list.participants.map((p) => [p.name, p.phone]);

describe('participant lists through the data gateway', () => {
  it('stores a participant with a valid phone, normalized, in a list kept in the account', async () => {
    const { gateway, listId } = await withList();
    const result = await gateway.addListParticipant(listId, {
      name: ' דנה כהן ',
      phone: '050-1234567',
    });
    expect(result.ok).toBe(true);
    const lists = await gateway.listParticipantLists();
    expect(lists.map((l) => l.name)).toEqual(['חברי המועדון']);
    expect(shape(lists[0])).toEqual([['דנה כהן', '+972501234567']]);
  });

  it('blocks an invalid phone or a missing name and stores nothing', async () => {
    const { gateway, listId } = await withList();
    expect(await gateway.addListParticipant(listId, { name: 'דנה', phone: '12ab' })).toEqual({
      ok: false,
      error: 'invalid-phone',
    });
    expect(await gateway.addListParticipant(listId, { name: '  ', phone: '0501234567' })).toEqual({
      ok: false,
      error: 'name-required',
    });
    expect((await gateway.listParticipantLists())[0].participants).toEqual([]);
  });

  it('blocks a phone that already exists in the same list, in any format, but allows it in another list', async () => {
    const { gateway, listId } = await withList();
    await gateway.addListParticipant(listId, { name: 'דנה', phone: '050-1234567' });
    expect(
      await gateway.addListParticipant(listId, { name: 'יוסי', phone: '+972501234567' }),
    ).toEqual({ ok: false, error: 'duplicate-phone' });
    expect(shape((await gateway.listParticipantLists())[0])).toEqual([['דנה', '+972501234567']]);
    const other = await gateway.createParticipantList('רשימה שנייה');
    if (!other.ok) throw new Error('setup');
    expect(
      (await gateway.addListParticipant(other.list.id, { name: 'יוסי', phone: '0501234567' })).ok,
    ).toBe(true);
  });

  it('edits a participant, and keeping its own phone is not a duplicate', async () => {
    const { gateway, listId } = await withList();
    const added = await gateway.addListParticipant(listId, { name: 'דנה', phone: '0501234567' });
    if (!added.ok) throw new Error('setup');
    const id = added.list.participants[0].id;
    const renamed = await gateway.updateListParticipant(listId, id, {
      name: 'דנה כהן',
      phone: '050-123-4567',
    });
    expect(renamed.ok).toBe(true);
    const moved = await gateway.updateListParticipant(listId, id, {
      name: 'דנה כהן',
      phone: '052-7654321',
    });
    expect(moved.ok).toBe(true);
    expect(shape((await gateway.listParticipantLists())[0])).toEqual([
      ['דנה כהן', '+972527654321'],
    ]);
  });

  it('deletes a participant, which frees its phone for reuse', async () => {
    const { gateway, listId } = await withList();
    const added = await gateway.addListParticipant(listId, { name: 'דנה', phone: '0501234567' });
    if (!added.ok) throw new Error('setup');
    const deleted = await gateway.deleteListParticipant(listId, added.list.participants[0].id);
    expect(deleted.ok && deleted.list.participants).toEqual([]);
    expect(
      (await gateway.addListParticipant(listId, { name: 'דנה', phone: '0501234567' })).ok,
    ).toBe(true);
  });

  it('requires a list name', async () => {
    const gateway = await signedIn();
    expect(await gateway.createParticipantList('   ')).toEqual({
      ok: false,
      error: 'list-name-required',
    });
    expect(await gateway.listParticipantLists()).toEqual([]);
  });

  it('keeps a list private to its organizer account', async () => {
    const { gateway, listId } = await withList();
    const added = await gateway.addListParticipant(listId, { name: 'דנה', phone: '0501234567' });
    if (!added.ok) throw new Error('setup');
    const personId = added.list.participants[0].id;
    await gateway.logout();
    expect(await gateway.listParticipantLists()).toEqual([]);
    expect(await gateway.createParticipantList('x')).toEqual({ ok: false, error: 'not-signed-in' });
    await gateway.signUp('other@example.com', 'sandwich-42');
    expect(await gateway.listParticipantLists()).toEqual([]);
    const notFound = { ok: false, error: 'not-found' };
    expect(await gateway.addListParticipant(listId, { name: 'x', phone: '0521234567' })).toEqual(
      notFound,
    );
    expect(
      await gateway.updateListParticipant(listId, personId, { name: 'x', phone: '0521234567' }),
    ).toEqual(notFound);
    expect(await gateway.deleteListParticipant(listId, personId)).toEqual(notFound);
    await gateway.logout();
    await gateway.login('dana@example.com', 'sandwich-42');
    expect(shape((await gateway.listParticipantLists())[0])).toEqual([['דנה', '+972501234567']]);
  });

  it('blocks an edit that would create a duplicate and leaves the participant unchanged', async () => {
    const { gateway, listId } = await withList();
    await gateway.addListParticipant(listId, { name: 'דנה', phone: '0501234567' });
    const second = await gateway.addListParticipant(listId, { name: 'יוסי', phone: '0527654321' });
    if (!second.ok) throw new Error('setup');
    const result = await gateway.updateListParticipant(listId, second.list.participants[1].id, {
      name: 'יוסי',
      phone: '+972-50-123-4567',
    });
    expect(result).toEqual({ ok: false, error: 'duplicate-phone' });
    expect(shape((await gateway.listParticipantLists())[0])).toEqual([
      ['דנה', '+972501234567'],
      ['יוסי', '+972527654321'],
    ]);
  });
});

describe('bulk import through the data gateway', () => {
  it('adds the valid entries in one call and skips invalid and duplicate ones, reporting the counts', async () => {
    const { gateway, listId } = await withList();
    await gateway.addListParticipant(listId, { name: 'קיים', phone: '0586667788' });
    const result = await gateway.importListParticipants(listId, [
      { name: 'דנה', phone: '050-1234567' },
      { name: 'דנה שוב', phone: '+972501234567' },
      { name: 'נועה', phone: '123' },
      { name: 'מיכל', phone: '058-666-7788' },
      { name: 'יוסי', phone: '0527654321' },
    ]);
    expect(result.ok && [result.added, result.skipped]).toEqual([2, 3]);
    expect(shape((await gateway.listParticipantLists())[0])).toEqual([
      ['קיים', '+972586667788'],
      ['דנה', '+972501234567'],
      ['יוסי', '+972527654321'],
    ]);
  });

  it('refuses a list that is not the signed-in organizer’s', async () => {
    const { gateway, listId } = await withList();
    await gateway.logout();
    expect(
      await gateway.importListParticipants(listId, [{ name: 'דנה', phone: '0501234567' }]),
    ).toEqual({ ok: false, error: 'not-found' });
  });
});
