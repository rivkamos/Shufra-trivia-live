import { MAX_IMAGE_BYTES, validateImageFile } from './question-image';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const bytes = (a: number[]) => new Uint8Array(a);

describe('validateImageFile (pure, no DOM, no real files)', () => {
  it('accepts png, jpeg, gif and webp whose signature matches', () => {
    expect(validateImageFile({ type: 'image/png', size: 1000 }, bytes(PNG))).toEqual({
      ok: true,
      mime: 'image/png',
    });
    expect(validateImageFile({ type: 'image/jpeg', size: 1000 }, bytes(JPEG))).toEqual({
      ok: true,
      mime: 'image/jpeg',
    });
    expect(validateImageFile({ type: 'image/gif', size: 1000 }, bytes(GIF))).toEqual({
      ok: true,
      mime: 'image/gif',
    });
    expect(validateImageFile({ type: 'image/webp', size: 1000 }, bytes(WEBP))).toEqual({
      ok: true,
      mime: 'image/webp',
    });
  });

  it('rejects a file over the size cap', () => {
    expect(validateImageFile({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 }, bytes(PNG))).toEqual(
      {
        ok: false,
        error: 'too-large',
      },
    );
  });

  it('rejects svg and other unsupported types', () => {
    expect(
      validateImageFile({ type: 'image/svg+xml', size: 100 }, bytes([0x3c, 0x73, 0x76, 0x67])),
    ).toEqual({
      ok: false,
      error: 'unsupported-type',
    });
    expect(
      validateImageFile({ type: 'application/pdf', size: 100 }, bytes([0x25, 0x50, 0x44, 0x46])),
    ).toEqual({
      ok: false,
      error: 'unsupported-type',
    });
  });

  it('rejects a file whose bytes are not the image its declared type claims', () => {
    // An svg/text payload renamed to .png reports image/png but has no png signature.
    expect(
      validateImageFile({ type: 'image/png', size: 100 }, bytes([0x3c, 0x73, 0x76, 0x67])),
    ).toEqual({
      ok: false,
      error: 'unsupported-type',
    });
    // Real jpeg bytes declared as png.
    expect(validateImageFile({ type: 'image/png', size: 100 }, bytes(JPEG))).toEqual({
      ok: false,
      error: 'unsupported-type',
    });
  });
});
