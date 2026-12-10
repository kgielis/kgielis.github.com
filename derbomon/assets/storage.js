import {
  DERBOMONS,
  TILE_STATUS,
  VALID_TILE_STATUSES,
  createEmptyTile,
  tileHasPhoto,
} from './catalog.js';
import {
  FirebaseStorageAdapter,
  firebaseConfig,
} from './firebase-adapter.js';
import {
  BACHELORMON_CAPTION_MAX_LENGTH,
  BACHELORMON_NAME_MAX_LENGTH,
  StorageAdapter,
  StorageValidationError,
  TileLockedError,
  assertValidBachelormonId,
  assertValidTileId,
  generateBachelormonId,
  normalizeBachelormonCreatePayload,
  normalizeUploadPayload,
  sortBachelormonsNewestFirst,
} from './storage-base.js';
import {
  MAX_RAW_IMAGE_BYTES,
  MAX_WEB_IMAGE_BYTES,
} from './image-scaler.js';

export {
  BACHELORMON_CAPTION_MAX_LENGTH,
  BACHELORMON_NAME_MAX_LENGTH,
  FirebaseStorageAdapter,
  StorageAdapter,
  StorageValidationError,
  TileLockedError,
  firebaseConfig,
};

const DEFAULT_DB_NAME = 'derbomon_mvp_v1';
const DEFAULT_DB_VERSION = 2;
const STORE_NAME = 'tiles';
const BACHELORMON_STORE_NAME = 'bachelormons';
const DEFAULT_CHANNEL_NAME = 'derbomon-storage-sync-v1';
const FALLBACK_STORAGE_PING_KEY = 'derbomon_sync_ping_v1';
const FALLBACK_BACHELORMON_PING_KEY = 'derbomon_bachelormon_sync_ping_v1';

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
    webPath: stored.webPath ?? null,
    originalPath: stored.originalPath ?? null,
    photoMeta: hasPhoto ? stored.photoMeta ?? null : null,
    updatedAt: stored.updatedAt ?? null,
  };
}

function normalizeBachelormonRecord(stored) {
  if (!stored || typeof stored !== 'object') {
    return null;
  }

  const displayBlob = stored.displayBlob ?? null;
  const originalBlob = stored.originalBlob ?? null;
  const displayUrl = stored.displayUrl ?? null;
  const originalUrl = stored.originalUrl ?? null;
  const hasPhoto = Boolean(displayBlob || displayUrl);

  return {
    id: String(stored.id),
    name: typeof stored.name === 'string' ? stored.name : '',
    caption: typeof stored.caption === 'string' ? stored.caption : '',
    hidden: Boolean(stored.hidden),
    hiddenAt: stored.hiddenAt ?? null,
    deleted: Boolean(stored.deleted),
    deletedAt: stored.deletedAt ?? null,
    createdAt: stored.createdAt ?? null,
    displayBlob,
    originalBlob,
    displayUrl,
    originalUrl,
    webPath: stored.webPath ?? null,
    originalPath: stored.originalPath ?? null,
    photoMeta: hasPhoto ? stored.photoMeta ?? null : null,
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
    this.driverName = 'indexeddb';
    this.dbName = options.dbName ?? DEFAULT_DB_NAME;
    this.channelName = options.channelName ?? DEFAULT_CHANNEL_NAME;
    this.instanceId = randomInstanceId();
    this.listeners = new Set();
    this.bachelormonListeners = new Set();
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
          } else if (payload.type === 'bachelormons-updated') {
            this._notifyBachelormonListeners();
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
        } else if (event.key === FALLBACK_BACHELORMON_PING_KEY) {
          this._notifyBachelormonListeners();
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

  _broadcastBachelormonChange(updatedId) {
    if (this.channel) {
      try {
        this.channel.postMessage({
          type: 'bachelormons-updated',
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
          FALLBACK_BACHELORMON_PING_KEY,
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

  async _notifyBachelormonListeners() {
    if (this.bachelormonListeners.size === 0) {
      return;
    }
    const snapshot = await this.listBachelormons();
    for (const listener of this.bachelormonListeners) {
      try {
        listener(snapshot);
      } catch (err) {
        console.error('Bachelormon storage listener failed:', err);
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
        if (!db.objectStoreNames.contains(BACHELORMON_STORE_NAME)) {
          db.createObjectStore(BACHELORMON_STORE_NAME, { keyPath: 'id' });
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

  async _runTransaction(mode, executor, storeName = STORE_NAME) {
    const db = await this._openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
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
    const { displayBlob, originalBlob, meta, onProgress } = normalizeUploadPayload(
      payload,
      legacyMeta
    );
    const totalBytes = Math.max(1, displayBlob.size + (originalBlob?.size ?? 0));
    if (onProgress) {
      onProgress({ phase: 'saving', percent: 50, bytesTransferred: 0, totalBytes });
    }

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

    if (onProgress) {
      onProgress({ phase: 'done', percent: 100, bytesTransferred: totalBytes, totalBytes });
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

  async listBachelormons() {
    const rows = await this._runTransaction(
      'readonly',
      (store, setResult) => {
        const req = store.getAll();
        req.onsuccess = () => setResult(req.result ?? []);
      },
      BACHELORMON_STORE_NAME
    );

    return sortBachelormonsNewestFirst(
      rows.map((row) => normalizeBachelormonRecord(row)).filter(Boolean)
    );
  }

  async createBachelormon(payload) {
    const { name, caption, displayBlob, originalBlob, meta, onProgress } =
      normalizeBachelormonCreatePayload(payload);
    const origBlob = originalBlob ?? displayBlob;

    if (displayBlob.size <= 0 || displayBlob.size > MAX_WEB_IMAGE_BYTES) {
      throw new StorageValidationError('Web-optimized image must be between 1 byte and 2 MB.');
    }
    if (origBlob.size <= 0 || origBlob.size > MAX_RAW_IMAGE_BYTES) {
      throw new StorageValidationError('Original photo must be between 1 byte and 25 MB.');
    }

    const totalBytes = Math.max(1, displayBlob.size + origBlob.size);
    if (onProgress) {
      onProgress({ phase: 'saving', percent: 50, bytesTransferred: 0, totalBytes });
    }

    const id = generateBachelormonId();
    const now = new Date().toISOString();
    const record = {
      id,
      name,
      caption,
      hidden: false,
      hiddenAt: null,
      deleted: false,
      deletedAt: null,
      createdAt: now,
      displayBlob,
      originalBlob: origBlob,
      displayUrl: null,
      originalUrl: null,
      webPath: null,
      originalPath: null,
      photoMeta: {
        mimeType: meta.mimeType ?? (displayBlob.type || 'image/webp'),
        originalMimeType:
          meta.originalMimeType ?? (origBlob.type || 'application/octet-stream'),
        originalFileName: meta.originalFileName ?? origBlob.name ?? null,
        width: meta.width ?? null,
        height: meta.height ?? null,
        originalWidth: meta.originalWidth ?? null,
        originalHeight: meta.originalHeight ?? null,
        originalSize: meta.originalSize ?? origBlob.size,
        compressedSize: meta.compressedSize ?? displayBlob.size,
        uploadedAt: now,
      },
    };

    const created = await this._runTransaction(
      'readwrite',
      (store, setResult) => {
        const putReq = store.put(record);
        putReq.onsuccess = () => setResult(normalizeBachelormonRecord(record));
      },
      BACHELORMON_STORE_NAME
    );

    if (onProgress) {
      onProgress({ phase: 'done', percent: 100, bytesTransferred: totalBytes, totalBytes });
    }

    this._broadcastBachelormonChange(id);
    await this._notifyBachelormonListeners();
    return created;
  }

  async setBachelormonHidden(monId, hidden) {
    assertValidBachelormonId(monId);
    const nextHidden = Boolean(hidden);

    let missingError = null;
    const updated = await this._runTransaction(
      'readwrite',
      (store, setResult, tx) => {
        const getReq = store.get(monId);
        getReq.onsuccess = () => {
          const existing = getReq.result;
          if (!existing) {
            missingError = new StorageValidationError(`Bachelormon "${monId}" was not found.`);
            tx.abort();
            return;
          }

          // Soft-delete / restore only — keep the record and both blobs intact.
          const nextRecord = {
            ...existing,
            hidden: nextHidden,
            hiddenAt: nextHidden ? new Date().toISOString() : null,
          };

          const putReq = store.put(nextRecord);
          putReq.onsuccess = () => setResult(normalizeBachelormonRecord(nextRecord));
        };
      },
      BACHELORMON_STORE_NAME
    ).catch((err) => {
      if (missingError) {
        throw missingError;
      }
      throw err;
    });

    if (missingError) {
      throw missingError;
    }

    this._broadcastBachelormonChange(monId);
    await this._notifyBachelormonListeners();
    return updated;
  }

  async archiveBachelormon(monId) {
    assertValidBachelormonId(monId);

    let missingError = null;
    const updated = await this._runTransaction(
      'readwrite',
      (store, setResult, tx) => {
        const getReq = store.get(monId);
        getReq.onsuccess = () => {
          const existing = getReq.result;
          if (!existing) {
            missingError = new StorageValidationError(`Bachelormon "${monId}" was not found.`);
            tx.abort();
            return;
          }

          // Archive from both /derbomon and /derbomonadmin — keep the record and both blobs intact.
          const nowIso = new Date().toISOString();
          const nextRecord = {
            ...existing,
            deleted: true,
            deletedAt: nowIso,
            hidden: true,
            hiddenAt: nowIso,
          };

          const putReq = store.put(nextRecord);
          putReq.onsuccess = () => setResult(normalizeBachelormonRecord(nextRecord));
        };
      },
      BACHELORMON_STORE_NAME
    ).catch((err) => {
      if (missingError) {
        throw missingError;
      }
      throw err;
    });

    if (missingError) {
      throw missingError;
    }

    this._broadcastBachelormonChange(monId);
    await this._notifyBachelormonListeners();
    return updated;
  }

  subscribeBachelormons(listener) {
    if (typeof listener !== 'function') {
      throw new StorageValidationError('subscribeBachelormons requires a function listener.');
    }
    this.bachelormonListeners.add(listener);
    return () => {
      this.bachelormonListeners.delete(listener);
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
    this.bachelormonListeners.clear();
  }
}

/**
 * Storage adapter configuration.
 * Defaults to Firebase (Cloud Storage + Cloud Firestore) for live multi-device sync.
 * Pass `?storage=local` in the URL (or `{ driver: 'indexeddb' }`) for offline local testing.
 */
export const DEFAULT_STORAGE_CONFIG = Object.freeze({
  driver: 'firebase',
  dbName: DEFAULT_DB_NAME,
  channelName: DEFAULT_CHANNEL_NAME,
  firebaseConfig,
});

/**
 * Determine which storage driver should be used based on explicit config or URL query params.
 * Supported query params: `?storage=local`, `?storage=indexeddb`, `?storage=firebase`.
 *
 * @param {{ driver?: string }} [config]
 * @param {string} [search]
 * @returns {'firebase' | 'indexeddb'}
 */
export function resolveStorageDriver(config, search) {
  const explicit = config?.driver;
  if (typeof explicit === 'string' && explicit.trim()) {
    const normalized = explicit.trim().toLowerCase();
    if (normalized === 'local' || normalized === 'indexeddb') {
      return 'indexeddb';
    }
    if (normalized === 'firebase' || normalized === 'cloud') {
      return 'firebase';
    }
    throw new Error(`Unsupported storage driver: "${String(explicit)}".`);
  }

  const queryString =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined' && typeof window.location?.search === 'string'
        ? window.location.search
        : '';

  if (queryString) {
    try {
      const params = new URLSearchParams(queryString);
      const requested = (params.get('storage') || '').trim().toLowerCase();
      if (requested === 'local' || requested === 'indexeddb') {
        return 'indexeddb';
      }
      if (requested === 'firebase' || requested === 'cloud') {
        return 'firebase';
      }
    } catch {
      // Ignore malformed query strings and fall through to default driver.
    }
  }

  return DEFAULT_STORAGE_CONFIG.driver;
}

/**
 * Instantiate the configured StorageAdapter.
 * @param {{
 *   driver?: string,
 *   dbName?: string,
 *   channelName?: string,
 *   firebaseConfig?: typeof firebaseConfig,
 *   collectionName?: string,
 *   storagePrefix?: string,
 *   sdkLoader?: Function,
 * }} [config]
 * @returns {StorageAdapter}
 */
export function createStorageAdapter(config = {}) {
  const driver = resolveStorageDriver(config);
  const merged = { ...DEFAULT_STORAGE_CONFIG, ...config, driver };
  switch (merged.driver) {
    case 'firebase':
      return new FirebaseStorageAdapter({
        config: merged.firebaseConfig,
        collectionName: merged.collectionName,
        storagePrefix: merged.storagePrefix,
        bachelormonCollectionName: merged.bachelormonCollectionName,
        bachelormonStoragePrefix: merged.bachelormonStoragePrefix,
        sdkLoader: merged.sdkLoader,
      });
    case 'indexeddb':
      return new IndexedDBAdapter({
        dbName: merged.dbName,
        channelName: merged.channelName,
      });
    default:
      throw new Error(`Unsupported storage driver: "${String(merged.driver)}".`);
  }
}
