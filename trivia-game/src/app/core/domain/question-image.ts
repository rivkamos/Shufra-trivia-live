/**
 * Pure rules for a question image. No DOM, no Angular.
 * SVG is deliberately not allowed: it can carry script and is never rendered.
 */

/** Largest file a person may pick (before the client downscales it). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Longest side after downscaling, in pixels. */
export const MAX_IMAGE_DIMENSION = 1280;
/**
 * Largest stored image reference (the data URL string). The question is rebroadcast in the public
 * state on every change, so it has to stay small. Phase B replaces the data URL with a short URL.
 */
export const MAX_IMAGE_DATA_URL_LENGTH = 400_000;

export const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export type ImageMime = (typeof ALLOWED_IMAGE_TYPES)[number];

export type ImageFileError = 'too-large' | 'unsupported-type';
export type ImageFileResult = { ok: true; mime: ImageMime } | { ok: false; error: ImageFileError };

/** How many leading bytes are needed to recognise every allowed signature. */
export const IMAGE_SIGNATURE_BYTES = 12;

const startsWith = (head: Uint8Array, sig: number[], offset = 0): boolean =>
  sig.every((b, i) => head[offset + i] === b);

/** The type the leading bytes really are, or undefined. Does not trust the declared MIME or extension. */
export function sniffImageType(head: Uint8Array): ImageMime | undefined {
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(head, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8))
    return 'image/webp';
  return undefined;
}

/** Checks a picked file from its declared type, size and first bytes. */
export function validateImageFile(
  file: { type: string; size: number },
  head: Uint8Array,
): ImageFileResult {
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type))
    return { ok: false, error: 'unsupported-type' };
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, error: 'too-large' };
  if (sniffImageType(head) !== file.type) return { ok: false, error: 'unsupported-type' };
  return { ok: true, mime: file.type as ImageMime };
}

const DATA_URL = /^data:(image\/(?:png|jpeg|webp|gif));base64,[A-Za-z0-9+/]+={0,2}$/;

/** True for a base64 data URL of an allowed raster type within the size cap. Anything else (svg, http, script) is false. */
export function isStoredImageRef(value: string): boolean {
  return value.length <= MAX_IMAGE_DATA_URL_LENGTH && DATA_URL.test(value);
}
