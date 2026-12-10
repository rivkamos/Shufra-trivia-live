import { MAX_LIST_SIZE, MAX_NAME_LENGTH } from '../../../core/domain/participant-input';
import { ImportRow } from './import-parser';
import { buildImportReport, IMPORT_REASON_MESSAGES } from './import-report';

const row = (line: number, name: string, phone: string): ImportRow => ({ line, name, phone });

describe('import report limits', () => {
  const row = (line: number, name: string, phone: string) => ({ line, name, phone });

  it('rejects a name that is too long and rows beyond the room left in the list', () => {
    const existing = Array.from(
      { length: MAX_LIST_SIZE - 1 },
      (_, i) => `+97252${String(i).padStart(7, '0')}`,
    );

    const report = buildImportReport(
      [
        row(2, 'א'.repeat(MAX_NAME_LENGTH + 1), '0501111111'),
        row(3, 'a', '0502222222'),
        row(4, 'b', '0503333333'),
      ],
      existing,
    );

    expect(report.accepted.map((r) => r.name)).toEqual(['a']);
    expect(report.rejected.map((r) => r.reason)).toEqual(['name-too-long', 'list-full']);
  });
});

describe('import report', () => {
  it('accepts valid rows with normalized phones', () => {
    const report = buildImportReport([row(2, ' דנה ', '050-1234567')], []);
    expect(report.accepted).toEqual([{ line: 2, name: 'דנה', phone: '+972501234567' }]);
    expect(report.rejected).toEqual([]);
  });

  it('rejects invalid phones and missing names with the reason and row', () => {
    const report = buildImportReport(
      [row(2, 'דנה', '12ab'), row(3, '', '0501234567'), row(4, 'יוסי', '')],
      [],
    );
    expect(report.accepted).toEqual([]);
    expect(report.rejected.map((r) => [r.line, r.reason])).toEqual([
      [2, 'invalid-phone'],
      [3, 'name-required'],
      [4, 'invalid-phone'],
    ]);
  });

  it('marks a repeat inside the file as duplicate, in any phone format, keeping the first', () => {
    const report = buildImportReport(
      [row(2, 'דנה', '050-1234567'), row(3, 'דנה שוב', '+972501234567')],
      [],
    );
    expect(report.accepted.map((r) => r.line)).toEqual([2]);
    expect(report.rejected).toEqual([
      { line: 3, name: 'דנה שוב', phone: '+972501234567', reason: 'duplicate-in-file' },
    ]);
  });

  it('marks a phone already in the list as duplicate against the list', () => {
    const report = buildImportReport([row(2, 'דנה', '0501234567')], ['+972501234567']);
    expect(report.rejected[0].reason).toBe('duplicate-in-list');
    expect(report.accepted).toEqual([]);
  });

  it('has a Hebrew message for every reason', () => {
    expect(Object.keys(IMPORT_REASON_MESSAGES).sort()).toEqual([
      'duplicate-in-file',
      'duplicate-in-list',
      'invalid-phone',
      'list-full',
      'name-required',
      'name-too-long',
    ]);
  });

  it('scenario: a file with duplicates and invalid numbers yields the right list and report', () => {
    const report = buildImportReport(
      [
        row(2, 'דנה כהן', '050-1234567'),
        row(3, 'יוסי לוי', '052 765 4321'),
        row(4, 'דנה (כפול)', '0501234567'),
        row(5, 'נועה', '123'),
        row(6, 'אורי', '0541112233'),
        row(7, 'קיים', '054-111-2233'),
        row(8, 'מיכל', '+972 58 666 7788'),
      ],
      ['+972586667788'],
    );
    expect(report.accepted.map((r) => [r.name, r.phone])).toEqual([
      ['דנה כהן', '+972501234567'],
      ['יוסי לוי', '+972527654321'],
      ['אורי', '+972541112233'],
    ]);
    expect(report.rejected.map((r) => [r.line, r.reason])).toEqual([
      [4, 'duplicate-in-file'],
      [5, 'invalid-phone'],
      [7, 'duplicate-in-file'],
      [8, 'duplicate-in-list'],
    ]);
    expect(report.acceptedCount).toBe(3);
    expect(report.rejectedCount).toBe(4);
  });
});
