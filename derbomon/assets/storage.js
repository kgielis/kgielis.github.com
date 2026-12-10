import {
  DERBOMONS,
  DERBOMON_BY_ID,
  TILE_STATUS,
  VALID_TILE_STATUSES,
  createEmptyTile,
  tileHasPhoto,
} from './catalog.js';

const DEFAULT_DB_NAME = 'derbomon_mvp_v1';
const DEFAULT_DB_VERSION = 1;
const STORE_NAME = 'tiles';
const DEFAULT_CHANNEL_NAME = 'derbomon-storage-sync-v1';
const FALLBACK_STORAGE_PING_KEY = 'derbomon_sync_ping_v1';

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
 * Remote backend adapters (e.g. Firebase Firestore + Cloud Storage in HEPH-8)
 * implement these exact 5 methods without modifying any UI components.
 */
export class StorageAdapter {
  /** @returns {Promise<Record<string, ReturnType<typeof createEmptyTile>>>} */
  async getAll() {
    throw new Error('StorageAdapter.getAll() must be implemented.');
  }

  /**
   * Upload both web-optimized display image and untouched original image.
   * @param {string} _id
   * @param {{ displayBlob: Blob, originalBlob?: Blob | null, meta?: Record<string, unknown> }} _payload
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
   * @param {(tiles: Record<string, ReturnType<typeof createEmptyTile>>) => void} _listener
   * @returns {() => void} Unsubscribe callback
   */
  subscribe(_listener) {
    throw new Error('StorageAdapter.subscribe() must be implemented.');
  }
}

function assertValidTileId(id) {
  if (!DERBOMON_BY_ID.has(id)) {
    throw new StorageValidationError(`Unknown Derbomon ID: "${String(id)}".`);
  }
}

function normalizeUploadPayload(payload, legacyMeta) {
  // Support canonical `{ displayBlob, originalBlob, meta }` as well as `(blob, meta)` convenience.
  if (payload instanceof Blob) {
    return {
      displayBlob: payload,
      originalBlob: payload,
      meta: legacyMeta ?? {},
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
  };
}

function normalizeTileRecord(id, stored) {
  if (!stored) {
    return createEmptyTile(id);
  }

  const displayBlob = stored.displayBlob ?? stored.photoBlob ?? null;
  const originalBlob = stored.originalBlob ?? null;
  const displayUrl = stored.displayUrl ?? stored.photoUrl ?? null;
  const originalUrl = stored.originalUrl ?? null;
  const hasPhoto = Boolean(displayBlob || displayUrl);

  const status =
    hasPhoto && VALID_TILE_STATUSES.has(stored.status) && stored.status !== TILE_STATUS.EMPTY
      ? stored.status
      : TILE_STATUS.EMPTY;

  return {
    id,
    status,
    locked: Boolean(stored.locked),
    displayBlob,
    originalBlob,
    displayUrl,
    originalUrl,
    photoMeta: hasPhoto ? stored.photoMeta ?? null : null,
    updatedAt: stored.updatedAt ?? null,
  };
}

function randomInstanceId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Local IndexedDB + BroadcastChannel implementation of StorageAdapter.
 * Stores both compressed web display Blobs and untouched original Blobs directly
 * in IndexedDB to avoid localStorage's ~5 MB ceiling.
 */
export class IndexedDBAdapter extends StorageAdapter {
  /**
   * @param {{ dbName?: string, channelName?: string }} [options]
   */
  constructor(options = {}) {
    super();
    this.dbName = options.dbName ?? DEFAULT_DB_NAME;
    this.channelName = options.channelName ?? DEFAULT_CHANNEL_NAME;
    this.instanceId = randomInstanceId();
    this.listeners = new Set();
    this.dbPromise = null;
    this.channel = null;

    this._setupCrossTabSync();
  }

  _setupCrossTabSync() {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(this.channelName);
        this.channel.addEventListener('message', (event) => {
          const payload = event?.data;
          if (!payload || payload.sourceId === this.instanceId) {
            return;
          }
          if (payload.type === 'tiles-updated') {
            this._notifyListeners();
          }
        });
      } catch {
        this.channel = null;
      }
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this._storageListener = (event) => {
        if (event.key === FALLBACK_STORAGE_PING_KEY) {
          this._notifyListeners();
        }
      };
      window.addEventListener('storage', this._storageListener);
    }
  }

  _broadcastChange(updatedId) {
    if (this.channel) {
      try {
        this.channel.postMessage({
          type: 'tiles-updated',
          sourceId: this.instanceId,
          updatedId,
          timestamp: Date.now(),
        });
      } catch {
        // Ignore broadcast errors in restricted browsing contexts.
      }
    }

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(
          FALLBACK_STORAGE_PING_KEY,
          `${this.instanceId}:${updatedId}:${Date.now()}`
        );
      } catch {
        // Ignore quota / privacy mode storage errors.
      }
    }
  }

  async _notifyListeners() {
    if (this.listeners.size === 0) {
      return;
    }
    const snapshot = await this.getAll();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch (err) {
        console.error('Derbomon storage listener failed:', err);
      }
    }
  }

  _openDatabase() {
    if (this.dbPromise) {
      return this.dbPromise;
    }

    if (typeof indexedDB === 'undefined') {
      return Promise.reject(
        new Error('IndexedDB is unavailable in this browser environment.')
      );
    }

    this.dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, DEFAULT_DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          this.dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        this.dbPromise = null;
        reject(request.error ?? new Error('Failed to open IndexedDB.'));
      };
    });

    return this.dbPromise;
  }

  async _runTransaction(mode, executor) {
    const db = await this._openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const store = tx.objectStore(STORE_NAME);
      let result;

      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));

      try {
        executor(
          store,
          (value) => {
            result = value;
          },
          tx
        );
      } catch (error) {
        reject(error);
      }
    });
  }

  async getAll() {
    const rows = await this._runTransaction('readonly', (store, setResult) => {
      const req = store.getAll();
      req.onsuccess = () => setResult(req.result ?? []);
    });

    const rowMap = new Map(rows.map((row) => [row.id, row]));
    const tilesById = {};
    for (const item of DERBOMONS) {
      tilesById[item.id] = normalizeTileRecord(item.id, rowMap.get(item.id));
    }
    return tilesById;
  }

  async uploadPhoto(id, payload, legacyMeta) {
    assertValidTileId(id);
    const { displayBlob, originalBlob, meta } = normalizeUploadPayload(payload, legacyMeta);

    let lockedError = null;
    const updated = await this._runTransaction('readwrite', (store, setResult, tx) => {
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const current = normalizeTileRecord(id, getReq.result);
        if (current.locked) {
          lockedError = new TileLockedError(id);
          tx.abort();
          return;
        }

        const now = new Date().toISOString();
        const record = {
          id,
          status: TILE_STATUS.PENDING,
          locked: false,
          displayBlob,
          originalBlob,
          displayUrl: null,
          originalUrl: null,
          photoMeta: {
            mimeType: meta.mimeType ?? (displayBlob.type || 'image/webp'),
            originalMimeType:
              meta.originalMimeType ?? (originalBlob?.type || 'application/octet-stream'),
            originalFileName: meta.originalFileName ?? originalBlob?.name ?? null,
            width: meta.width ?? null,
            height: meta.height ?? null,
            originalWidth: meta.originalWidth ?? null,
            originalHeight: meta.originalHeight ?? null,
            originalSize: meta.originalSize ?? originalBlob?.size ?? null,
            compressedSize: meta.compressedSize ?? displayBlob.size,
            uploadedAt: now,
          },
          updatedAt: now,
        };

        const putReq = store.put(record);
        putReq.onsuccess = () => setResult(normalizeTileRecord(id, record));
      };
    }).catch((err) => {
      if (lockedError) {
        throw lockedError;
      }
      throw err;
    });

    if (lockedError) {
      throw lockedError;
    }

    if (!updated) {
      throw new TileLockedError(id);
    }

    this._broadcastChange(id);
    await this._notifyListeners();
    return updated;
  }

  async updateTile(id, patch) {
    assertValidTileId(id);
    if (!patch || typeof patch !== 'object') {
      throw new StorageValidationError('updateTile requires a patch object.');
    }

    if (patch.status !== undefined && !VALID_TILE_STATUSES.has(patch.status)) {
      throw new StorageValidationError(`Invalid tile status: "${String(patch.status)}".`);
    }

    let validationError = null;
    const updated = await this._runTransaction('readwrite', (store, setResult, tx) => {
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const current = normalizeTileRecord(id, getReq.result);
        const hasPhoto = tileHasPhoto(current);

        if (
          patch.status !== undefined &&
          patch.status !== TILE_STATUS.EMPTY &&
          !hasPhoto
        ) {
          validationError = new StorageValidationError(
            'Cannot set review status on an empty tile.'
          );
          tx.abort();
          return;
        }

        if (patch.status === TILE_STATUS.EMPTY && hasPhoto) {
          validationError = new StorageValidationError(
            'Use deletePhoto() to clear a tile back to empty.'
          );
          tx.abort();
          return;
        }

        const nextStatus = patch.status !== undefined ? patch.status : current.status;
        const nextLocked = patch.locked !== undefined ? Boolean(patch.locked) : current.locked;

        const record = {
          ...current,
          status: nextStatus,
          locked: nextLocked,
          updatedAt: new Date().toISOString(),
        };

        const putReq = store.put(record);
        putReq.onsuccess = () => setResult(normalizeTileRecord(id, record));
      };
    }).catch((err) => {
      if (validationError) {
        throw validationError;
      }
      throw err;
    });

    if (validationError) {
      throw validationError;
    }

    this._broadcastChange(id);
    await this._notifyListeners();
    return updated;
  }

  async deletePhoto(id) {
    assertValidTileId(id);

    const updated = await this._runTransaction('readwrite', (store, setResult) => {
      const delReq = store.delete(id);
      delReq.onsuccess = () => setResult(createEmptyTile(id));
    });

    this._broadcastChange(id);
    await this._notifyListeners();
    return updated;
  }

  subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new StorageValidationError('subscribe requires a function listener.');
    }
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  destroy() {
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    if (typeof window !== 'undefined' && this._storageListener) {
      window.removeEventListener('storage', this._storageListener);
    }
    this.listeners.clear();
  }
}

/**
 * Storage adapter configuration.
 * Keep driver config centralized so HEPH-8 can swap in Firebase (Cloud Storage + Firestore).
 */
export const DEFAULT_STORAGE_CONFIG = Object.freeze({
  driver: 'indexeddb',
  dbName: DEFAULT_DB_NAME,
  channelName: DEFAULT_CHANNEL_NAME,
});

/**
 * Instantiate the configured StorageAdapter.
 * @param {{ driver?: string, dbName?: string, channelName?: string }} [config]
 * @returns {StorageAdapter}
 */
export function createStorageAdapter(config = DEFAULT_STORAGE_CONFIG) {
  const merged = { ...DEFAULT_STORAGE_CONFIG, ...config };
  switch (merged.driver) {
    case 'indexeddb':
      return new IndexedDBAdapter({
        dbName: merged.dbName,
        channelName: merged.channelName,
      });
    default:
      throw new Error(`Unsupported storage driver: "${String(merged.driver)}".`);
  }
}
