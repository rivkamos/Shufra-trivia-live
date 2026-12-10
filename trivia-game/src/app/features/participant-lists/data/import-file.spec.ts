import { readImportRows } from './import-file';

const csv = (name: string, text: string) => ({
  name,
  text: async () => text,
  arrayBuffer: async () => new ArrayBuffer(0),
});

describe('reading an import file', () => {
  it('parses a .csv by its text', async () => {
    expect(await readImportRows(csv('אנשים.CSV', '﻿שם,טלפון\nדנה,0501234567'))).toEqual([
      { line: 2, name: 'דנה', phone: '0501234567' },
    ]);
  });

  it('refuses other file types', async () => {
    await expect(readImportRows(csv('a.pdf', ''))).rejects.toThrow('unsupported');
  });
});
