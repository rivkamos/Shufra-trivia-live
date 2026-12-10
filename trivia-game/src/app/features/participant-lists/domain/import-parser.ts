/**
 * Pure parsing of imported participant files: text in, rows out. No Angular, no DOM, no I/O.
 * (Excel bytes are turned into the same string table by data/xlsx-reader.ts.)
 */

/** One data row as found in the file. `line` is the 1-based row number in the file. */
export interface ImportRow {
  line: number;
  name: string;
  phone: string;
}

/** Splits CSV text into a table of trimmed cells. Blank lines stay as empty rows so row numbers match the file. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(source);
  const table: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    table.push(row);
    row = [];
  };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) endCell();
    else if (ch === '\n') endRow();
    else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length > 0) endRow();
  return table;
}

/** Excel in Hebrew locales saves "CSV" with semicolons; also accept tabs. Decided by the first line. */
function detectDelimiter(source: string): string {
  const first = source.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '');
  const counts = [',', ';', '\t'].map((d) => [d, first.split(d).length - 1] as const);
  const best = counts.reduce((a, b) => (b[1] > a[1] ? b : a));
  return best[1] > 0 ? best[0] : ',';
}

const NAME_HEADERS = ['שם', 'שם מלא', 'name', 'full name', 'fullname'];
const PHONE_HEADERS = [
  'טלפון',
  'נייד',
  'פלאפון',
  'סלולרי',
  'מספר טלפון',
  'phone',
  'mobile',
  'cell',
  'tel',
  'telephone',
  'phone number',
];

/**
 * Turns a table of cells into data rows. Header rule: the first non-empty row is a header when
 * either of its first two cells is a known column title (name/phone in Hebrew or English); the
 * titles also say which column holds the phone. Otherwise column 1 is the name and column 2 the
 * phone, and the first row is data. Blank rows are skipped but keep their row numbers.
 */
export function tableToRows(table: string[][]): ImportRow[] {
  const firstIndex = table.findIndex((r) => r.some((c) => c !== ''));
  if (firstIndex < 0) return [];
  const titles = table[firstIndex].slice(0, 2).map((c) => c.toLowerCase());
  const isHeader = titles.some((t) => NAME_HEADERS.includes(t) || PHONE_HEADERS.includes(t));
  let nameColumn = 0;
  let phoneColumn = 1;
  if (isHeader) {
    if (PHONE_HEADERS.includes(titles[0]) || NAME_HEADERS.includes(titles[1] ?? '')) {
      nameColumn = 1;
      phoneColumn = 0;
    }
  }
  const rows: ImportRow[] = [];
  table.forEach((cells, index) => {
    if (index < firstIndex || (isHeader && index === firstIndex)) return;
    if (cells.every((c) => c === '')) return;
    rows.push({ line: index + 1, name: cells[nameColumn] ?? '', phone: cells[phoneColumn] ?? '' });
  });
  return rows;
}
