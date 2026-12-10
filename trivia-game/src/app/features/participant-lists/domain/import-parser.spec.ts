import { parseCsv, tableToRows } from './import-parser';

describe('CSV parsing', () => {
  it('splits rows and fields, tolerating CRLF, keeping a blank line as an empty row', () => {
    expect(parseCsv('דנה,0501234567\r\n\r\nיוסי,0527654321\n')).toEqual([
      ['דנה', '0501234567'],
      [''],
      ['יוסי', '0527654321'],
    ]);
  });
});

describe('CSV edge cases', () => {
  it('strips a UTF-8 BOM and reads quoted fields with commas, quotes and newlines', () => {
    const text = '﻿שם,טלפון\n"כהן, דנה",050-1234567\n"אורי ""הגדול""","052\n7654321"';
    expect(parseCsv(text)).toEqual([
      ['שם', 'טלפון'],
      ['כהן, דנה', '050-1234567'],
      ['אורי "הגדול"', '052\n7654321'],
    ]);
  });

  it('accepts semicolons (Hebrew Excel) and tabs as separators', () => {
    expect(parseCsv('דנה;0501234567\nיוסי;0527654321')).toEqual([
      ['דנה', '0501234567'],
      ['יוסי', '0527654321'],
    ]);
    expect(parseCsv('דנה\t0501234567')).toEqual([['דנה', '0501234567']]);
  });
});

describe('table to rows', () => {
  it('detects a Hebrew or English header row and drops it', () => {
    for (const header of [
      ['שם', 'טלפון'],
      ['Name', 'Phone'],
      ['name', 'mobile'],
    ]) {
      expect(tableToRows([header, ['דנה', '0501234567']])).toEqual([
        { line: 2, name: 'דנה', phone: '0501234567' },
      ]);
    }
  });

  it('treats the first row as data when it is not a header', () => {
    expect(tableToRows([['דנה', '0501234567']])).toEqual([
      { line: 1, name: 'דנה', phone: '0501234567' },
    ]);
    // A person whose phone is garbage is still data, not a header.
    expect(tableToRows([['דנה', 'abc']])).toEqual([{ line: 1, name: 'דנה', phone: 'abc' }]);
  });

  it('follows the header when the phone column comes first', () => {
    expect(
      tableToRows([
        ['טלפון', 'שם'],
        ['0501234567', 'דנה'],
      ]),
    ).toEqual([{ line: 2, name: 'דנה', phone: '0501234567' }]);
  });

  it('skips blank rows but keeps the original row numbers, and tolerates a missing phone cell', () => {
    expect(tableToRows([['שם', 'טלפון'], [''], ['דנה']])).toEqual([
      { line: 3, name: 'דנה', phone: '' },
    ]);
  });
});
