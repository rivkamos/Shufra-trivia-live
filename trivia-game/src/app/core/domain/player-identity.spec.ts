import { playerIdForName } from './player-identity';

describe('playerIdForName', () => {
  const players = [{ id: '+972509999999', name: 'אורח' }];

  it('a name held by exactly one roster entry is that entry', () => {
    expect(playerIdForName('דנה', ['+972501234567'], players)).toBe('+972501234567');
  });

  it('a name shared by several roster entries is a player of its own', () => {
    const entries = ['+972501234567', '+972527654321'];
    expect(playerIdForName('דנה', entries, [{ id: entries[0], name: 'דנה' }])).toBe('name:דנה');
  });

  it('a name outside the roster is whoever already plays under it', () => {
    expect(playerIdForName('אורח', [], players)).toBe('+972509999999');
  });

  it('a new name outside the roster gets an id of its own', () => {
    expect(playerIdForName('נועה', [], players)).toBe('name:נועה');
  });
});
