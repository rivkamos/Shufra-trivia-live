import { MAX_LIST_SIZE, MAX_NAME_LENGTH } from '../../../core/domain/participant-input';
import { normalizePhone } from '../../../core/domain/phone-number';
import { ImportRow } from './import-parser';

export type ImportRejectReason =
  | 'name-required'
  | 'name-too-long'
  | 'invalid-phone'
  | 'duplicate-in-file'
  | 'duplicate-in-list'
  | 'list-full';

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
  'name-too-long': 'השם ארוך מדי (עד 100 תווים)',
  'invalid-phone': 'מספר טלפון לא תקין',
  'duplicate-in-file': 'מספר כפול בקובץ (מופיע קודם באותו קובץ)',
  'duplicate-in-list': 'המספר כבר קיים ברשימה',
  'list-full': 'אין מקום ברשימה (עד 5,000 משתתפים)',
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
    else if (name.length > MAX_NAME_LENGTH)
      rejected.push({ line, name, phone: phone ?? rawPhone, reason: 'name-too-long' });
    else if (!phone) rejected.push({ line, name, phone: rawPhone, reason: 'invalid-phone' });
    else if (inList.has(phone)) rejected.push({ line, name, phone, reason: 'duplicate-in-list' });
    else if (seen.has(phone)) rejected.push({ line, name, phone, reason: 'duplicate-in-file' });
    else if (existingPhones.length + accepted.length >= MAX_LIST_SIZE)
      rejected.push({ line, name, phone, reason: 'list-full' });
    else {
      seen.add(phone);
      accepted.push({ line, name, phone });
    }
  }
  return { accepted, rejected, acceptedCount: accepted.length, rejectedCount: rejected.length };
}
