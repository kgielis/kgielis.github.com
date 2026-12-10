/**
 * Client-side image validation, EXIF-stripping web display compression,
 * and untouched original preservation for dual-blob storage.
 */

export const MAX_RAW_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_WEB_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_EDGE_PX = 1200;
export const WEBP_QUALITY = 0.8;
export const JPEG_QUALITY = 0.82;

const IMAGE_EXTENSION_RE = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;

const EXTENSION_MIME_MAP = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
};

/**
 * Resolve a safe `image/*` MIME type from a File's MIME or filename extension.
 * @param {string | undefined} mime
 * @param {string | undefined} filename
 * @param {string} [fallback]
 */
export function inferImageMimeType(mime, filename, fallback = 'image/jpeg') {
  const normalized = typeof mime === 'string' ? mime.trim().toLowerCase() : '';
  if (normalized.startsWith('image/') && normalized !== 'image/svg+xml') {
    return normalized;
  }
  const match = typeof filename === 'string' ? filename.match(IMAGE_EXTENSION_RE) : null;
  if (match) {
    const ext = match[1].toLowerCase();
    if (EXTENSION_MIME_MAP[ext]) {
      return EXTENSION_MIME_MAP[ext];
    }
  }
  return fallback;
}

export class ImageScaleError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'ImageScaleError';
    this.code = code;
  }
}

/**
 * Validate that a File/Blob looks like an image within size limits.
 * @param {File | Blob | null | undefined} file
 * @param {number} [maxRawBytes]
 */
export function validateImageFile(file, maxRawBytes = MAX_RAW_IMAGE_BYTES) {
  if (!file || typeof file.size !== 'number') {
    throw new ImageScaleError('MISSING_FILE', 'No image file selected.');
  }

  if (file.size <= 0) {
    throw new ImageScaleError('EMPTY_FILE', 'The selected file is empty.');
  }

  const mime = typeof file.type === 'string' ? file.type.toLowerCase() : '';
  const name = typeof file.name === 'string' ? file.name : '';
  const isImageMime = mime.startsWith('image/') && mime !== 'image/svg+xml';
  const hasImageExtension = mime === '' && IMAGE_EXTENSION_RE.test(name);

  if (!isImageMime && !hasImageExtension) {
    throw new ImageScaleError(
      'INVALID_TYPE',
      'Please select a valid photo (JPG, PNG, WebP, or camera image).'
    );
  }

  if (file.size > maxRawBytes) {
    const maxMb = Math.round(maxRawBytes / (1024 * 1024));
    throw new ImageScaleError(
      'FILE_TOO_LARGE',
      `Photo is too large (max ${maxMb} MB). Try a smaller image.`
    );
  }
}

/**
 * Compute target dimensions clamped to maxEdge without upscaling.
 * @param {number} width
 * @param {number} height
 * @param {number} [maxEdge]
 */
export function computeScaledDimensions(width, height, maxEdge = MAX_EDGE_PX) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new ImageScaleError('INVALID_DIMENSIONS', 'Could not read image dimensions.');
  }

  const longest = Math.max(width, height);
  const scale = longest > maxEdge ? maxEdge / longest : 1;

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Decode an image Blob/File via ImageBitmap (honoring EXIF orientation) or HTMLImageElement fallback.
 * @param {Blob} file
 */
async function decodeImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          if (typeof bitmap.close === 'function') {
            bitmap.close();
          }
        },
      };
    } catch {
      // Fallback below handles browsers without createImageBitmap options or specific formats.
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(
          new ImageScaleError(
            'DECODE_FAILED',
            'Could not read that photo. Please try a JPG, PNG, or WebP image.'
          )
        );
      image.src = objectUrl;
    });

    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

/**
 * Promise wrapper around HTMLCanvasElement.toBlob.
 * @param {HTMLCanvasElement} canvas
 * @param {string} mimeType
 * @param {number} quality
 * @returns {Promise<Blob | null>}
 */
function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Generate a web-optimized display Blob (max 1200px, WebP/JPEG, EXIF stripped)
 * while preserving the untouched original File/Blob alongside metadata.
 *
 * @param {File | Blob} file
 * @param {{ maxEdge?: number, maxRawBytes?: number }} [options]
 */
export async function scaleAndCompressImage(file, options = {}) {
  const maxEdge = options.maxEdge ?? MAX_EDGE_PX;
  const maxRawBytes = options.maxRawBytes ?? MAX_RAW_IMAGE_BYTES;

  validateImageFile(file, maxRawBytes);

  let decoded;
  try {
    decoded = await decodeImageSource(file);
  } catch (error) {
    if (error instanceof ImageScaleError) {
      throw error;
    }
    throw new ImageScaleError(
      'DECODE_FAILED',
      'Could not read that photo. Please try a JPG, PNG, or WebP image.'
    );
  }

  try {
    const target = computeScaledDimensions(decoded.width, decoded.height, maxEdge);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new ImageScaleError('CANVAS_UNAVAILABLE', 'Canvas rendering is unavailable.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, 0, 0, target.width, target.height);

    // Prefer WebP; Safari/older browsers that don't encode WebP may return null or PNG.
    let displayBlob = await canvasToBlob(canvas, 'image/webp', WEBP_QUALITY);
    let mimeType = 'image/webp';

    if (!displayBlob || displayBlob.type !== 'image/webp') {
      // Paint white background before JPEG encoding in case the source image had alpha transparency.
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, target.width, target.height);
      ctx.restore();

      displayBlob = await canvasToBlob(canvas, 'image/jpeg', JPEG_QUALITY);
      mimeType = 'image/jpeg';
    }

    if (!displayBlob) {
      throw new ImageScaleError('ENCODE_FAILED', 'Failed to compress image.');
    }

    // Ensure the web-optimized copy stays within the 2 MB Cloud Storage rule limit.
    const maxWebBytes = options.maxWebBytes ?? MAX_WEB_IMAGE_BYTES;
    if (displayBlob.size > maxWebBytes) {
      for (const q of [0.68, 0.54, 0.4]) {
        const candidate = await canvasToBlob(canvas, mimeType, q);
        if (candidate && candidate.size < displayBlob.size) {
          displayBlob = candidate;
        }
        if (displayBlob.size <= maxWebBytes) {
          break;
        }
      }
    }

    if (displayBlob.size > maxWebBytes) {
      throw new ImageScaleError(
        'WEB_TOO_LARGE',
        'Compressed preview still exceeds 2 MB. Please try a smaller photo.'
      );
    }

    const originalFileName = typeof file.name === 'string' && file.name ? file.name : null;
    const originalMimeType = inferImageMimeType(file.type, originalFileName, displayBlob.type || mimeType);

    return {
      displayBlob,
      originalBlob: file,
      mimeType: displayBlob.type || mimeType,
      originalMimeType,
      originalFileName,
      width: target.width,
      height: target.height,
      originalWidth: decoded.width,
      originalHeight: decoded.height,
      originalSize: file.size,
      compressedSize: displayBlob.size,
    };
  } finally {
    decoded.cleanup();
  }
}
