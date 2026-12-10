import { normalizePhone } from '../../../core/domain/phone-number';
import { ImportRow } from './import-parser';

export type ImportRejectReason =
  'name-required' | 'invalid-phone' | 'duplicate-in-file' | 'duplicate-in-list';

export interface AcceptedRow {
  line: number;
  name: string;
  /** Canonical E.164 phone. */
  phone: string;
}

export interface RejectedRow {
  line: number;
  name: string;
  /** Normalized when it was valid (duplicates), otherwise as typed in the file. */
  phone: string;
  reason: ImportRejectReason;
}

export interface ImportReport {
  accepted: AcceptedRow[];
  rejected: RejectedRow[];
  acceptedCount: number;
  rejectedCount: number;
}

/** Hebrew explanation shown per rejected row. */
export const IMPORT_REASON_MESSAGES: Record<ImportRejectReason, string> = {
  'name-required': 'חסר שם',
  'invalid-phone': 'מספר טלפון לא תקין',
  'duplicate-in-file': 'מספר כפול בקובץ (מופיע קודם באותו קובץ)',
  'duplicate-in-list': 'המספר כבר קיים ברשימה',
};

/**
 * Validates parsed rows against the rules the gateway enforces. Pure: the caller passes the
 * canonical phones already in the list. The first occurrence of a phone in the file wins.
 */
export function buildImportReport(
  rows: ImportRow[],
  existingPhones: readonly string[],
): ImportReport {
  const inList = new Set(existingPhones);
  const seen = new Set<string>();
  const accepted: AcceptedRow[] = [];
  const rejected: RejectedRow[] = [];
  for (const { line, name: rawName, phone: rawPhone } of rows) {
    const name = rawName.trim();
    const phone = normalizePhone(rawPhone);
    if (!name) rejected.push({ line, name, phone: phone ?? rawPhone, reason: 'name-required' });
    else if (!phone) rejected.push({ line, name, phone: rawPhone, reason: 'invalid-phone' });
    else if (inList.has(phone)) rejected.push({ line, name, phone, reason: 'duplicate-in-list' });
    else if (seen.has(phone)) rejected.push({ line, name, phone, reason: 'duplicate-in-file' });
    else {
      seen.add(phone);
      accepted.push({ line, name, phone });
    }
  }
  return { accepted, rejected, acceptedCount: accepted.length, rejectedCount: rejected.length };
}
