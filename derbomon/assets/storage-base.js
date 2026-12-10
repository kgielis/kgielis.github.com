import { DERBOMON_BY_ID } from './catalog.js';

export const BACHELORMON_NAME_MAX_LENGTH = 60;
export const BACHELORMON_CAPTION_MAX_LENGTH = 200;
export const BACHELORMON_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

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

  /**
   * List all Bachelormons sorted newest first.
   * @returns {Promise<Array<Record<string, unknown>>>}
   */
  async listBachelormons() {
    throw new Error('StorageAdapter.listBachelormons() must be implemented.');
  }

  /**
   * Create a new user-submitted Bachelormon with dual web/original images.
   * @param {{
   *   name: string,
   *   caption?: string,
   *   displayBlob: Blob,
   *   originalBlob?: Blob | null,
   *   meta?: Record<string, unknown>,
   *   onProgress?: (progress: { phase: string, percent: number, bytesTransferred: number, totalBytes: number }) => void,
   * }} _payload
   */
  async createBachelormon(_payload) {
    throw new Error('StorageAdapter.createBachelormon() must be implemented.');
  }

  /**
   * Soft-delete or restore a Bachelormon by toggling `hidden` and `hiddenAt`.
   * Never deletes Firestore records or Cloud Storage files.
   * @param {string} _monId
   * @param {boolean} _hidden
   */
  async setBachelormonHidden(_monId, _hidden) {
    throw new Error('StorageAdapter.setBachelormonHidden() must be implemented.');
  }

  /**
   * Archive (soft-delete from both public board and admin portal) by setting
   * `deleted: true`, `deletedAt`, `hidden: true`, and `hiddenAt`.
   * Never deletes Firestore records or Cloud Storage files.
   * @param {string} _monId
   */
  async archiveBachelormon(_monId) {
    throw new Error('StorageAdapter.archiveBachelormon() must be implemented.');
  }

  /**
   * Subscribe to real-time Bachelormon updates (sorted newest first).
   * @param {(bachelormons: Array<Record<string, unknown>>) => void} _listener
   * @param {(error: Error) => void} [_onError]
   * @returns {() => void} Unsubscribe callback
   */
  subscribeBachelormons(_listener, _onError) {
    throw new Error('StorageAdapter.subscribeBachelormons() must be implemented.');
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
 * Generate a URL-safe, rule-compliant Bachelormon document ID.
 * @returns {string}
 */
export function generateBachelormonId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
  return `bm-${timePart}-${randPart}`;
}

/**
 * Validate a Bachelormon document ID against the rule-safe character set.
 * @param {string} monId
 */
export function assertValidBachelormonId(monId) {
  if (typeof monId !== 'string' || !BACHELORMON_ID_RE.test(monId)) {
    throw new StorageValidationError(`Invalid Bachelormon ID: "${String(monId)}".`);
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

/**
 * Validate and normalize a createBachelormon payload.
 * @param {Record<string, unknown>} payload
 */
export function normalizeBachelormonCreatePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new StorageValidationError(
      'createBachelormon requires { name, caption, displayBlob, originalBlob, meta }.'
    );
  }

  const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
  if (!rawName) {
    throw new StorageValidationError('Please enter a name for your Bachelormon.');
  }
  if (rawName.length > BACHELORMON_NAME_MAX_LENGTH) {
    throw new StorageValidationError(
      `Bachelormon name must be ${BACHELORMON_NAME_MAX_LENGTH} characters or fewer.`
    );
  }

  const rawCaption =
    payload.caption === undefined || payload.caption === null
      ? ''
      : typeof payload.caption === 'string'
        ? payload.caption.trim()
        : null;
  if (rawCaption === null) {
    throw new StorageValidationError('Bachelormon caption must be text.');
  }
  if (rawCaption.length > BACHELORMON_CAPTION_MAX_LENGTH) {
    throw new StorageValidationError(
      `Caption must be ${BACHELORMON_CAPTION_MAX_LENGTH} characters or fewer.`
    );
  }

  if (!(payload.displayBlob instanceof Blob)) {
    throw new StorageValidationError('Please select a photo for your Bachelormon.');
  }
  if (payload.originalBlob != null && !(payload.originalBlob instanceof Blob)) {
    throw new StorageValidationError('originalBlob must be a Blob or File when provided.');
  }

  return {
    name: rawName,
    caption: rawCaption,
    displayBlob: payload.displayBlob,
    originalBlob: payload.originalBlob ?? null,
    meta: payload.meta && typeof payload.meta === 'object' ? payload.meta : {},
    onProgress: typeof payload.onProgress === 'function' ? payload.onProgress : null,
  };
}

/**
 * Sort Bachelormons newest first. Records with pending (null) server timestamps stay on top.
 * @template {{ id?: string, createdAt?: string | null }} T
 * @param {Array<T>} list
 * @returns {Array<T>}
 */
export function sortBachelormonsNewestFirst(list) {
  return [...list].sort((a, b) => {
    const aTime = a?.createdAt ? Date.parse(a.createdAt) : Number.POSITIVE_INFINITY;
    const bTime = b?.createdAt ? Date.parse(b.createdAt) : Number.POSITIVE_INFINITY;
    const safeA = Number.isNaN(aTime) ? 0 : aTime;
    const safeB = Number.isNaN(bTime) ? 0 : bTime;
    if (safeA !== safeB) {
      return safeB - safeA;
    }
    return String(b?.id ?? '').localeCompare(String(a?.id ?? ''));
  });
}
