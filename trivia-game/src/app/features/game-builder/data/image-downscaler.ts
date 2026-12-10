import { Injectable } from '@angular/core';
import {
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_IMAGE_DIMENSION,
  isStoredImageRef,
} from '../../../core/domain/question-image';

/** Turns a validated picked file into a small opaque image reference, or undefined when it cannot be made small enough. */
export abstract class ImageDownscaler {
  abstract toImageRef(file: Blob): Promise<string | undefined>;
}

/**
 * Browser implementation: decodes, scales the longest side down to MAX_IMAGE_DIMENSION and re-encodes
 * through a canvas as WebP (PNG where the browser has no WebP encoder). Re-encoding also drops
 * metadata and anything appended to the file. Animated gifs become their first frame.
 * Phase B replaces this with an upload that returns a storage URL.
 */
@Injectable({ providedIn: 'root' })
export class CanvasImageDownscaler extends ImageDownscaler {
  async toImageRef(file: Blob): Promise<string | undefined> {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      return undefined; // not decodable as an image
    }
    try {
      let longest = MAX_IMAGE_DIMENSION;
      for (let attempt = 0; attempt < 4; attempt++) {
        const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL('image/webp', 0.8);
        if (url.length <= MAX_IMAGE_DATA_URL_LENGTH && isStoredImageRef(url)) return url;
        longest = Math.round(longest * 0.7);
      }
      return undefined;
    } finally {
      bitmap.close();
    }
  }
}
