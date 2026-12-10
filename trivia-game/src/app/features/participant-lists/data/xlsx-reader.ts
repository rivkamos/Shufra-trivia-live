/**
 * Excel (.xlsx) bytes to the same string table the CSV parser produces.
 * The library is imported on demand, so it is only downloaded when an Excel file is chosen.
 */
export async function readXlsxTable(bytes: ArrayBuffer): Promise<string[][]> {
  const { readSheet } = await import('read-excel-file/universal-single-thread');
  const sheet = await readSheet(bytes);
  return sheet.map((row) => row.map(cellToText));
}

/**
 * Excel stores a phone typed as 0501234567 as the number 501234567, losing the leading zero.
 * An integer of 8-9 digits is therefore read as an Israeli national number again.
 */
function cellToText(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'number')
    return Number.isInteger(cell) && /^\d{8,9}$/.test(String(cell)) ? `0${cell}` : String(cell);
  if (cell instanceof Date) return '';
  return String(cell).trim();
}
