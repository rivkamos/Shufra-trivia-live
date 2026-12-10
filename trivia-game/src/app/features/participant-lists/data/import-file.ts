import { ImportRow, parseCsv, tableToRows } from '../domain/import-parser';

/** The slice of a browser File this needs, so tests can pass plain objects. */
export interface ImportSource {
  name: string;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** Picks the parser by extension. Excel support is loaded lazily and only for .xlsx. */
export async function readImportRows(file: ImportSource): Promise<ImportRow[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt'))
    return tableToRows(parseCsv(await file.text()));
  if (name.endsWith('.xlsx')) {
    const { readXlsxTable } = await import('./xlsx-reader');
    return tableToRows(await readXlsxTable(await file.arrayBuffer()));
  }
  throw new Error('unsupported');
}
