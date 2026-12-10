import { DERBOMON_BY_ID } from './catalog.js';

export class TileLockedError extends Error {
  /**
   * @param {string} id
   */
  constructor(id) {
    super('This Derbomon is locked and cannot be overridden.');
    this.name = 'TileLockedError';
    this.code = 'TILE_LOCKED';
    this.tileId = id;
  }
}

export class StorageValidationError extends Error {
  /**
   * @param {string} message
   */
  constructor(message) {
    super(message);
    this.name = 'StorageValidationError';
    this.code = 'VALIDATION_ERROR';
  }
}

/**
 * Base StorageAdapter contract.
 * Implemented by both FirebaseStorageAdapter (production) and IndexedDBAdapter (?storage=local).
 */
export class StorageAdapter {
  /** @returns {Promise<Record<string, ReturnType<import('./catalog.js').createEmptyTile>>>} */
  async getAll() {
    throw new Error('StorageAdapter.getAll() must be implemented.');
  }

  /**
   * Upload both web-optimized display image and untouched original image.
   * @param {string} _id
   * @param {{ displayBlob: Blob, originalBlob?: Blob | null, meta?: Record<string, unknown>, onProgress?: (progress: { phase: string, percent: number, bytesTransferred: number, totalBytes: number }) => void }} _payload
   */
  async uploadPhoto(_id, _payload) {
    throw new Error('StorageAdapter.uploadPhoto() must be implemented.');
  }

  /**
   * @param {string} _id
   * @param {{ status?: string, locked?: boolean }} _patch
   */
  async updateTile(_id, _patch) {
    throw new Error('StorageAdapter.updateTile() must be implemented.');
  }

  /** @param {string} _id */
  async deletePhoto(_id) {
    throw new Error('StorageAdapter.deletePhoto() must be implemented.');
  }

  /**
   * @param {(tiles: Record<string, ReturnType<import('./catalog.js').createEmptyTile>>) => void} _listener
   * @returns {() => void} Unsubscribe callback
   */
  subscribe(_listener) {
    throw new Error('StorageAdapter.subscribe() must be implemented.');
  }
}

/**
 * Ensure a Derbomon tile ID is one of the 15 valid catalog entries.
 * @param {string} id
 */
export function assertValidTileId(id) {
  if (!DERBOMON_BY_ID.has(id)) {
    throw new StorageValidationError(`Unknown Derbomon ID: "${String(id)}".`);
  }
}

/**
 * Validate and normalize uploadPhoto payloads.
 * Supports canonical `{ displayBlob, originalBlob, meta, onProgress }` as well as `(blob, meta)` convenience.
 */
export function normalizeUploadPayload(payload, legacyMeta) {
  if (payload instanceof Blob) {
    return {
      displayBlob: payload,
      originalBlob: payload,
      meta: legacyMeta ?? {},
      onProgress: null,
    };
  }
  if (!payload || typeof payload !== 'object' || !(payload.displayBlob instanceof Blob)) {
    throw new StorageValidationError('uploadPhoto requires { displayBlob, originalBlob, meta }.');
  }
  if (payload.originalBlob != null && !(payload.originalBlob instanceof Blob)) {
    throw new StorageValidationError('originalBlob must be a Blob or File when provided.');
  }
  return {
    displayBlob: payload.displayBlob,
    originalBlob: payload.originalBlob ?? null,
    meta: payload.meta ?? {},
    onProgress: typeof payload.onProgress === 'function' ? payload.onProgress : null,
  };
}
