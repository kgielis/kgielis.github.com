import {
  DERBOMONS,
  DERBOMON_IDS,
  TILE_STATUS,
  VALID_TILE_STATUSES,
  createEmptyTile,
  tileHasPhoto,
} from './catalog.js';
import {
  MAX_RAW_IMAGE_BYTES,
  MAX_WEB_IMAGE_BYTES,
  inferImageMimeType,
} from './image-scaler.js';
import {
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

export const FIREBASE_SDK_VERSION = '13.5.0';
export const FIREBASE_SDK_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
export const DEFAULT_COLLECTION_NAME = 'derbomons';
export const DEFAULT_STORAGE_PREFIX = 'derbomon';
export const DEFAULT_BACHELORMON_COLLECTION_NAME = 'bachelormons';
export const DEFAULT_BACHELORMON_STORAGE_PREFIX = 'bachelormon';
export const DEFAULT_APP_NAME = 'derbomon-krakau';

export const MAX_WEB_BYTES = MAX_WEB_IMAGE_BYTES;
export const MAX_ORIGINAL_BYTES = MAX_RAW_IMAGE_BYTES;

/**
 * Public client-side Firebase configuration for derbomon-krakau.
 * Access control is enforced server-side via Firestore & Cloud Storage Security Rules.
 */
export const firebaseConfig = Object.freeze({
  apiKey: 'AIzaSyDDxrK5p-4XaW_zg7BoM2N3LX7wiiyQ4Ug',
  authDomain: 'derbomon-krakau.firebaseapp.com',
  projectId: 'derbomon-krakau',
  storageBucket: 'derbomon-krakau.firebasestorage.app',
  messagingSenderId: '441037260211',
  appId: '1:441037260211:web:ce3cb3ea885729b32737c6',
});

const MIME_TO_EXT = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

let cachedSdkPromise = null;

/**
 * Lazily load Firebase v13.5.0 modular ESM modules from Google's CDN.
 * Keeps offline / `?storage=local` mode completely free of network requests.
 */
export function loadFirebaseSdk() {
  if (!cachedSdkPromise) {
    cachedSdkPromise = Promise.all([
      import(`${FIREBASE_SDK_BASE}/firebase-app.js`),
      import(`${FIREBASE_SDK_BASE}/firebase-firestore.js`),
      import(`${FIREBASE_SDK_BASE}/firebase-storage.js`),
    ])
      .then(([app, firestore, storage]) => ({ app, firestore, storage }))
      .catch((error) => {
        cachedSdkPromise = null;
        throw error;
      });
  }
  return cachedSdkPromise;
}

/**
 * Convert a Firestore Timestamp / Date / ISO string into an ISO 8601 string or null.
 * @param {unknown} value
 * @returns {string | null}
 */
export function timestampToIso(value) {
  if (!value) {
    return null;
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'object' && typeof value.toDate === 'function') {
    const date = value.toDate();
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
  }
  if (typeof value === 'object' && typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000).toISOString();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  return null;
}

/**
 * Resolve a safe image/* MIME type suitable for Cloud Storage rules (`image/.*`).
 * @param {string | undefined | null} mime
 * @param {string | undefined | null} filename
 * @param {string} [fallback]
 */
export function resolveImageMimeType(mime, filename, fallback = 'image/jpeg') {
  return inferImageMimeType(mime ?? '', filename ?? '', fallback);
}

/**
 * Sanitize an original filename for Firebase Cloud Storage paths and Content-Disposition headers.
 * @param {string | undefined | null} rawName
 * @param {string} [fallbackExt]
 */
export function sanitizeStorageFilename(rawName, fallbackExt = 'jpg') {
  const safeExt = String(fallbackExt || 'jpg')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '') || 'jpg';

  if (typeof rawName !== 'string' || !rawName.trim()) {
    return `photo.${safeExt}`;
  }

  // Strip any directory segments before cleaning characters.
  const baseName = rawName.split(/[\\/]/).pop() || '';
  const cleaned = baseName
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^\.+/, '')
    .replace(/^_+|_+$/g, '');

  if (!cleaned) {
    return `photo.${safeExt}`;
  }

  const lastDot = cleaned.lastIndexOf('.');
  let stem = cleaned;
  let ext = '';
  if (lastDot > 0 && lastDot < cleaned.length - 1) {
    stem = cleaned.slice(0, lastDot);
    ext = cleaned.slice(lastDot + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  const finalExt = ext || safeExt;
  const maxStemLen = Math.max(8, 72 - finalExt.length);
  const trimmedStem = stem.slice(0, maxStemLen).replace(/[._-]+$/g, '') || 'photo';

  return `${trimmedStem}.${finalExt}`;
}

/**
 * Convert a raw Firestore `derbomons/{tileId}` document into the UI tile shape.
 * @param {string} id
 * @param {Record<string, unknown> | null | undefined} data
 */
export function firestoreDocToTile(id, data) {
  if (!data || typeof data !== 'object') {
    return createEmptyTile(id);
  }

  const displayUrl = typeof data.webUrl === 'string' && data.webUrl ? data.webUrl : null;
  const originalUrl =
    typeof data.originalUrl === 'string' && data.originalUrl ? data.originalUrl : null;
  const webPath = typeof data.webPath === 'string' && data.webPath ? data.webPath : null;
  const originalPath =
    typeof data.originalPath === 'string' && data.originalPath ? data.originalPath : null;
  const hasPhoto = Boolean(displayUrl);

  const status =
    hasPhoto && VALID_TILE_STATUSES.has(data.status) && data.status !== TILE_STATUS.EMPTY
      ? data.status
      : TILE_STATUS.EMPTY;

  return {
    id,
    status,
    locked: Boolean(data.locked),
    displayBlob: null,
    originalBlob: null,
    displayUrl,
    originalUrl,
    webPath,
    originalPath,
    photoMeta: hasPhoto
      ? {
          originalFileName:
            typeof data.originalFilename === 'string' && data.originalFilename
              ? data.originalFilename
              : null,
          originalMimeType:
            typeof data.originalMimeType === 'string' && data.originalMimeType
              ? data.originalMimeType
              : null,
          originalSize:
            typeof data.originalSizeBytes === 'number' && Number.isFinite(data.originalSizeBytes)
              ? data.originalSizeBytes
              : null,
        }
      : null,
    updatedAt: timestampToIso(data.updatedAt),
  };
}

/**
 * Convert a raw Firestore `bachelormons/{monId}` document into the UI Bachelormon shape.
 * @param {string} id
 * @param {Record<string, unknown> | null | undefined} data
 */
export function firestoreDocToBachelormon(id, data) {
  if (!data || typeof data !== 'object') {
    return null;
  }

  const displayUrl = typeof data.webUrl === 'string' && data.webUrl ? data.webUrl : null;
  const originalUrl =
    typeof data.originalUrl === 'string' && data.originalUrl ? data.originalUrl : null;
  const webPath = typeof data.webPath === 'string' && data.webPath ? data.webPath : null;
  const originalPath =
    typeof data.originalPath === 'string' && data.originalPath ? data.originalPath : null;

  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    caption: typeof data.caption === 'string' ? data.caption : '',
    hidden: Boolean(data.hidden),
    hiddenAt: timestampToIso(data.hiddenAt),
    deleted: Boolean(data.deleted),
    deletedAt: timestampToIso(data.deletedAt),
    createdAt: timestampToIso(data.createdAt),
    displayBlob: null,
    originalBlob: null,
    displayUrl,
    originalUrl,
    webPath,
    originalPath,
    photoMeta: displayUrl
      ? {
          originalFileName:
            typeof data.originalFilename === 'string' && data.originalFilename
              ? data.originalFilename
              : null,
          originalMimeType:
            typeof data.originalMimeType === 'string' && data.originalMimeType
              ? data.originalMimeType
              : null,
          originalSize:
            typeof data.originalSizeBytes === 'number' && Number.isFinite(data.originalSizeBytes)
              ? data.originalSizeBytes
              : null,
        }
      : null,
  };
}

/**
 * Create a clean empty Firestore document payload containing ONLY the 10 allowed schema fields.
 * @param {unknown} updatedAt
 * @param {boolean} [locked]
 */
function createEmptyFirestoreDoc(updatedAt, locked = false) {
  return {
    status: TILE_STATUS.EMPTY,
    locked: Boolean(locked),
    webUrl: null,
    webPath: null,
    originalUrl: null,
    originalPath: null,
    originalFilename: null,
    originalMimeType: null,
    originalSizeBytes: null,
    updatedAt,
  };
}

/**
 * Wrap Firebase's `uploadBytesResumable` in a Promise with byte-level progress reporting.
 */
function uploadBlobResumable(storageApi, storageRef, blob, metadata, onBytesProgress) {
  return new Promise((resolve, reject) => {
    const task = storageApi.uploadBytesResumable(storageRef, blob, metadata);
    task.on(
      'state_changed',
      (snapshot) => {
        if (typeof onBytesProgress === 'function') {
          onBytesProgress(snapshot.bytesTransferred ?? 0, snapshot.totalBytes ?? blob.size);
        }
      },
      (error) => {
        reject(error);
      },
      () => {
        if (typeof onBytesProgress === 'function') {
          onBytesProgress(blob.size, blob.size);
        }
        resolve(task.snapshot);
      }
    );
  });
}

/**
 * Firebase (Cloud Firestore + Cloud Storage) implementation of StorageAdapter.
 * - Stores dual copies (web-optimized <= 2 MB + untouched original <= 25 MB) in Cloud Storage.
 * - Keeps all timestamped Storage objects (no deletes) as a full weekend archive.
 * - Syncs tile state in real time across devices using Firestore `onSnapshot`.
 */
export class FirebaseStorageAdapter extends StorageAdapter {
  /**
   * @param {{
   *   config?: typeof firebaseConfig,
   *   collectionName?: string,
   *   storagePrefix?: string,
   *   appName?: string,
   *   sdkLoader?: typeof loadFirebaseSdk,
   *   now?: () => number,
   * }} [options]
   */
  constructor(options = {}) {
    super();
    this.driverName = 'firebase';
    this.config = options.config ?? firebaseConfig;
    this.collectionName = options.collectionName ?? DEFAULT_COLLECTION_NAME;
    this.storagePrefix = options.storagePrefix ?? DEFAULT_STORAGE_PREFIX;
    this.bachelormonCollectionName =
      options.bachelormonCollectionName ?? DEFAULT_BACHELORMON_COLLECTION_NAME;
    this.bachelormonStoragePrefix =
      options.bachelormonStoragePrefix ?? DEFAULT_BACHELORMON_STORAGE_PREFIX;
    this.appName = options.appName ?? DEFAULT_APP_NAME;
    this.sdkLoader = options.sdkLoader ?? loadFirebaseSdk;
    this.now = options.now ?? (() => Date.now());

    this.listeners = new Set();
    this.errorListeners = new Set();
    this.bachelormonListeners = new Set();
    this.bachelormonErrorListeners = new Set();
    this._readyPromise = null;
    this._firestoreUnsub = null;
    this._snapshotStarting = false;
    this._bachelormonUnsub = null;
    this._bachelormonSnapshotStarting = false;
    this._destroyed = false;
  }

  _ensureReady() {
    if (this._readyPromise) {
      return this._readyPromise;
    }

    this._readyPromise = (async () => {
      const sdk = await this.sdkLoader();
      const { app: appApi, firestore, storage: storageApi } = sdk;

      const existingApps = typeof appApi.getApps === 'function' ? appApi.getApps() : [];
      const existing = existingApps.find((entry) => entry.name === this.appName);
      const firebaseApp = existing ?? appApi.initializeApp(this.config, this.appName);

      const db = firestore.getFirestore(firebaseApp);
      const bucket = storageApi.getStorage(firebaseApp);

      return { app: firebaseApp, db, bucket, firestore, storageApi };
    })().catch((error) => {
      this._readyPromise = null;
      throw error;
    });

    return this._readyPromise;
  }

  _buildValidTilesQuery(db, firestore) {
    // Filter explicitly by the 15 catalog document IDs so Firestore rules enforcing
    // `isValidTileId(tileId)` allow collection reads and real-time `onSnapshot` listeners.
    return firestore.query(
      firestore.collection(db, this.collectionName),
      firestore.where(firestore.documentId(), 'in', DERBOMON_IDS)
    );
  }

  _snapshotToTilesMap(snapshot) {
    const rowMap = new Map();
    snapshot.forEach((docSnap) => {
      rowMap.set(docSnap.id, docSnap.data());
    });

    const tilesById = {};
    for (const item of DERBOMONS) {
      tilesById[item.id] = firestoreDocToTile(item.id, rowMap.get(item.id));
    }
    return tilesById;
  }

  async _isTileLockedInFirestore(db, firestore, id) {
    try {
      const snap = await firestore.getDoc(firestore.doc(db, this.collectionName, id));
      return snap.exists() && snap.data()?.locked === true;
    } catch {
      return false;
    }
  }

  async getAll() {
    const { db, firestore } = await this._ensureReady();
    const q = this._buildValidTilesQuery(db, firestore);
    const snapshot = await firestore.getDocs(q);
    return this._snapshotToTilesMap(snapshot);
  }

  async uploadPhoto(id, payload, legacyMeta) {
    assertValidTileId(id);
    const { displayBlob, originalBlob, meta, onProgress } = normalizeUploadPayload(
      payload,
      legacyMeta
    );

    const origBlob = originalBlob ?? displayBlob;

    if (displayBlob.size <= 0 || displayBlob.size > MAX_WEB_BYTES) {
      throw new StorageValidationError('Web-optimized image must be between 1 byte and 2 MB.');
    }
    if (origBlob.size <= 0 || origBlob.size > MAX_ORIGINAL_BYTES) {
      throw new StorageValidationError('Original photo must be between 1 byte and 25 MB.');
    }

    const { db, bucket, firestore, storageApi } = await this._ensureReady();
    const docRef = firestore.doc(db, this.collectionName, id);

    // Pre-flight lock check before uploading large photos over mobile networks.
    const existingSnap = await firestore.getDoc(docRef);
    if (existingSnap.exists() && existingSnap.data()?.locked === true) {
      throw new TileLockedError(id);
    }

    const webMime = resolveImageMimeType(displayBlob.type || meta.mimeType, null, 'image/webp');
    const webExt = MIME_TO_EXT[webMime] || 'jpg';

    const rawOriginalName =
      (typeof meta.originalFileName === 'string' && meta.originalFileName) ||
      (typeof origBlob.name === 'string' && origBlob.name) ||
      null;
    const origMime = resolveImageMimeType(
      origBlob.type || meta.originalMimeType,
      rawOriginalName,
      webMime
    );
    const origExt = MIME_TO_EXT[origMime] || webExt;
    const safeFilename = sanitizeStorageFilename(rawOriginalName, origExt);

    const timestamp = this.now();
    const webPath = `${this.storagePrefix}/${id}/web/${timestamp}.${webExt}`;
    const originalPath = `${this.storagePrefix}/${id}/original/${timestamp}-${safeFilename}`;

    const webRef = storageApi.ref(bucket, webPath);
    const origRef = storageApi.ref(bucket, originalPath);

    let webTransferred = 0;
    let origTransferred = 0;
    const totalBytes = Math.max(1, displayBlob.size + origBlob.size);

    const reportProgress = (phase, forcedPercent = null) => {
      if (!onProgress) {
        return;
      }
      const bytesTransferred = Math.min(totalBytes, webTransferred + origTransferred);
      const computed = Math.min(99, Math.round((bytesTransferred / totalBytes) * 100));
      onProgress({
        phase,
        percent: forcedPercent !== null ? forcedPercent : computed,
        bytesTransferred,
        totalBytes,
      });
    };

    reportProgress('uploading', 0);

    try {
      await Promise.all([
        uploadBlobResumable(
          storageApi,
          webRef,
          displayBlob,
          {
            contentType: webMime,
            cacheControl: 'public, max-age=31536000, immutable',
          },
          (transferred) => {
            webTransferred = transferred;
            reportProgress('uploading');
          }
        ),
        uploadBlobResumable(
          storageApi,
          origRef,
          origBlob,
          {
            contentType: origMime,
            contentDisposition: `attachment; filename="${id}-original-${safeFilename}"`,
            cacheControl: 'public, max-age=31536000, immutable',
          },
          (transferred) => {
            origTransferred = transferred;
            reportProgress('uploading');
          }
        ),
      ]);
    } catch (error) {
      if (error?.code === 'storage/unauthorized') {
        if (await this._isTileLockedInFirestore(db, firestore, id)) {
          throw new TileLockedError(id);
        }
        throw new Error(
          'Upload was blocked by storage rules. Please ensure the photo is a valid image under 25 MB.'
        );
      }
      throw error;
    }

    reportProgress('saving', 99);

    const [webUrl, originalUrl] = await Promise.all([
      storageApi.getDownloadURL(webRef),
      storageApi.getDownloadURL(origRef),
    ]);

    const firestoreDoc = {
      status: TILE_STATUS.PENDING,
      locked: false,
      webUrl,
      webPath,
      originalUrl,
      originalPath,
      originalFilename: safeFilename,
      originalMimeType: origMime,
      originalSizeBytes: origBlob.size,
      updatedAt: firestore.serverTimestamp(),
    };

    try {
      await firestore.runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        if (snap.exists() && snap.data()?.locked === true) {
          throw new TileLockedError(id);
        }
        tx.set(docRef, firestoreDoc);
      });
    } catch (error) {
      if (error instanceof TileLockedError) {
        throw error;
      }
      if (error?.code === 'permission-denied') {
        if (await this._isTileLockedInFirestore(db, firestore, id)) {
          throw new TileLockedError(id);
        }
      }
      throw error;
    }

    reportProgress('done', 100);

    return firestoreDocToTile(id, {
      ...firestoreDoc,
      updatedAt: new Date(timestamp).toISOString(),
    });
  }

  async updateTile(id, patch) {
    assertValidTileId(id);
    if (!patch || typeof patch !== 'object') {
      throw new StorageValidationError('updateTile requires a patch object.');
    }
    if (patch.status !== undefined && !VALID_TILE_STATUSES.has(patch.status)) {
      throw new StorageValidationError(`Invalid tile status: "${String(patch.status)}".`);
    }

    const { db, firestore } = await this._ensureReady();
    const docRef = firestore.doc(db, this.collectionName, id);

    const updated = await firestore.runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      const raw = snap.exists() ? snap.data() : null;
      const current = firestoreDocToTile(id, raw);
      const hasPhoto = tileHasPhoto(current);

      if (patch.status !== undefined && patch.status !== TILE_STATUS.EMPTY && !hasPhoto) {
        throw new StorageValidationError('Cannot set review status on an empty tile.');
      }
      if (patch.status === TILE_STATUS.EMPTY && hasPhoto) {
        throw new StorageValidationError('Use deletePhoto() to clear a tile back to empty.');
      }

      const nextStatus = patch.status !== undefined ? patch.status : current.status;
      const nextLocked = patch.locked !== undefined ? Boolean(patch.locked) : current.locked;

      if (snap.exists()) {
        // Update only status/locked/updatedAt so webUrl and originalUrl remain untouched
        // (satisfying Firestore rules that block changing photo URLs while locked == true).
        tx.update(docRef, {
          status: nextStatus,
          locked: nextLocked,
          updatedAt: firestore.serverTimestamp(),
        });
        return firestoreDocToTile(id, {
          ...raw,
          status: nextStatus,
          locked: nextLocked,
          updatedAt: new Date(this.now()).toISOString(),
        });
      }

      const newDoc = createEmptyFirestoreDoc(firestore.serverTimestamp(), nextLocked);
      tx.set(docRef, newDoc);
      return firestoreDocToTile(id, {
        ...newDoc,
        updatedAt: new Date(this.now()).toISOString(),
      });
    });

    return updated;
  }

  async deletePhoto(id) {
    assertValidTileId(id);

    const { db, firestore } = await this._ensureReady();
    const docRef = firestore.doc(db, this.collectionName, id);
    const snap = await firestore.getDoc(docRef);

    if (!snap.exists()) {
      return createEmptyTile(id);
    }

    // Keep all uploaded objects in Firebase Cloud Storage (full weekend archive — no deletes).
    // If the tile is currently locked, unlock it first so Firestore rules that guard
    // webUrl/originalUrl changes while `resource.data.locked == true` allow clearing.
    if (snap.data()?.locked === true) {
      await firestore.updateDoc(docRef, {
        locked: false,
        updatedAt: firestore.serverTimestamp(),
      });
    }

    await firestore.updateDoc(docRef, createEmptyFirestoreDoc(firestore.serverTimestamp(), false));

    return createEmptyTile(id);
  }

  async _startSnapshotListener() {
    if (this._destroyed || this._firestoreUnsub || this._snapshotStarting) {
      return;
    }
    this._snapshotStarting = true;

    try {
      const { db, firestore } = await this._ensureReady();
      if (this._destroyed || this.listeners.size === 0) {
        return;
      }

      const q = this._buildValidTilesQuery(db, firestore);
      this._firestoreUnsub = firestore.onSnapshot(
        q,
        (snapshot) => {
          const tilesById = this._snapshotToTilesMap(snapshot);
          for (const listener of this.listeners) {
            try {
              listener(tilesById);
            } catch (err) {
              console.error('Derbomon Firebase listener failed:', err);
            }
          }
        },
        (error) => {
          console.error('Derbomon Firestore snapshot error:', error);
          for (const onError of this.errorListeners) {
            try {
              onError(error);
            } catch {
              // Ignore observer errors.
            }
          }
        }
      );
    } catch (error) {
      console.error('Failed to start Derbomon Firestore listener:', error);
      for (const onError of this.errorListeners) {
        try {
          onError(error);
        } catch {
          // Ignore observer errors.
        }
      }
    } finally {
      this._snapshotStarting = false;
    }
  }

  _stopSnapshotListener() {
    if (this._firestoreUnsub) {
      try {
        this._firestoreUnsub();
      } catch {
        // Ignore cleanup errors.
      }
      this._firestoreUnsub = null;
    }
  }

  subscribe(listener, onError) {
    if (typeof listener !== 'function') {
      throw new StorageValidationError('subscribe requires a function listener.');
    }

    this.listeners.add(listener);
    if (typeof onError === 'function') {
      this.errorListeners.add(onError);
    }

    this._startSnapshotListener();

    return () => {
      this.listeners.delete(listener);
      if (typeof onError === 'function') {
        this.errorListeners.delete(onError);
      }
      if (this.listeners.size === 0) {
        this._stopSnapshotListener();
      }
    };
  }

  _snapshotToBachelormons(snapshot) {
    const items = [];
    snapshot.forEach((docSnap) => {
      const normalized = firestoreDocToBachelormon(docSnap.id, docSnap.data());
      if (normalized) {
        items.push(normalized);
      }
    });
    return sortBachelormonsNewestFirst(items);
  }

  async listBachelormons() {
    const { db, firestore } = await this._ensureReady();
    const snapshot = await firestore.getDocs(
      firestore.collection(db, this.bachelormonCollectionName)
    );
    return this._snapshotToBachelormons(snapshot);
  }

  async createBachelormon(payload) {
    const { name, caption, displayBlob, originalBlob, meta, onProgress } =
      normalizeBachelormonCreatePayload(payload);

    const origBlob = originalBlob ?? displayBlob;

    if (displayBlob.size <= 0 || displayBlob.size > MAX_WEB_BYTES) {
      throw new StorageValidationError('Web-optimized image must be between 1 byte and 2 MB.');
    }
    if (origBlob.size <= 0 || origBlob.size > MAX_ORIGINAL_BYTES) {
      throw new StorageValidationError('Original photo must be between 1 byte and 25 MB.');
    }

    const { db, bucket, firestore, storageApi } = await this._ensureReady();
    const monId = generateBachelormonId();

    const webMime = resolveImageMimeType(displayBlob.type || meta.mimeType, null, 'image/webp');
    const webExt = MIME_TO_EXT[webMime] || 'jpg';

    const rawOriginalName =
      (typeof meta.originalFileName === 'string' && meta.originalFileName) ||
      (typeof origBlob.name === 'string' && origBlob.name) ||
      null;
    const origMime = resolveImageMimeType(
      origBlob.type || meta.originalMimeType,
      rawOriginalName,
      webMime
    );
    const origExt = MIME_TO_EXT[origMime] || webExt;
    const safeFilename = sanitizeStorageFilename(rawOriginalName, origExt);
    const safeSlug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || monId;

    const timestamp = this.now();
    const webPath = `${this.bachelormonStoragePrefix}/${monId}/web/${timestamp}.${webExt}`;
    const originalPath = `${this.bachelormonStoragePrefix}/${monId}/original/${timestamp}-${safeFilename}`;

    const webRef = storageApi.ref(bucket, webPath);
    const origRef = storageApi.ref(bucket, originalPath);

    let webTransferred = 0;
    let origTransferred = 0;
    const totalBytes = Math.max(1, displayBlob.size + origBlob.size);

    const reportProgress = (phase, forcedPercent = null) => {
      if (!onProgress) {
        return;
      }
      const bytesTransferred = Math.min(totalBytes, webTransferred + origTransferred);
      const computed = Math.min(99, Math.round((bytesTransferred / totalBytes) * 100));
      onProgress({
        phase,
        percent: forcedPercent !== null ? forcedPercent : computed,
        bytesTransferred,
        totalBytes,
      });
    };

    reportProgress('uploading', 0);

    try {
      await Promise.all([
        uploadBlobResumable(
          storageApi,
          webRef,
          displayBlob,
          {
            contentType: webMime,
            cacheControl: 'public, max-age=31536000, immutable',
          },
          (transferred) => {
            webTransferred = transferred;
            reportProgress('uploading');
          }
        ),
        uploadBlobResumable(
          storageApi,
          origRef,
          origBlob,
          {
            contentType: origMime,
            contentDisposition: `attachment; filename="bachelormon-${safeSlug}-original-${safeFilename}"`,
            cacheControl: 'public, max-age=31536000, immutable',
          },
          (transferred) => {
            origTransferred = transferred;
            reportProgress('uploading');
          }
        ),
      ]);
    } catch (error) {
      if (error?.code === 'storage/unauthorized') {
        throw new Error(
          'Upload was blocked by storage rules. Please ensure the photo is a valid image under 25 MB.'
        );
      }
      throw error;
    }

    reportProgress('saving', 99);

    const [webUrl, originalUrl] = await Promise.all([
      storageApi.getDownloadURL(webRef),
      storageApi.getDownloadURL(origRef),
    ]);

    const firestoreDoc = {
      name,
      caption,
      hidden: false,
      hiddenAt: null,
      webUrl,
      webPath,
      originalUrl,
      originalPath,
      originalFilename: safeFilename,
      originalMimeType: origMime,
      originalSizeBytes: origBlob.size,
      createdAt: firestore.serverTimestamp(),
    };

    const docRef = firestore.doc(db, this.bachelormonCollectionName, monId);
    await firestore.setDoc(docRef, firestoreDoc);

    reportProgress('done', 100);

    return firestoreDocToBachelormon(monId, {
      ...firestoreDoc,
      createdAt: new Date(timestamp).toISOString(),
    });
  }

  async setBachelormonHidden(monId, hidden) {
    assertValidBachelormonId(monId);
    const nextHidden = Boolean(hidden);

    const { db, firestore } = await this._ensureReady();
    const docRef = firestore.doc(db, this.bachelormonCollectionName, monId);
    const snap = await firestore.getDoc(docRef);
    if (!snap.exists()) {
      throw new StorageValidationError(`Bachelormon "${monId}" was not found.`);
    }

    // Soft-delete / restore only — never delete Firestore documents or Cloud Storage files.
    await firestore.updateDoc(docRef, {
      hidden: nextHidden,
      hiddenAt: nextHidden ? firestore.serverTimestamp() : null,
    });

    return firestoreDocToBachelormon(monId, {
      ...snap.data(),
      hidden: nextHidden,
      hiddenAt: nextHidden ? new Date(this.now()).toISOString() : null,
    });
  }

  async archiveBachelormon(monId) {
    assertValidBachelormonId(monId);

    const { db, firestore } = await this._ensureReady();
    const docRef = firestore.doc(db, this.bachelormonCollectionName, monId);
    const snap = await firestore.getDoc(docRef);
    if (!snap.exists()) {
      throw new StorageValidationError(`Bachelormon "${monId}" was not found.`);
    }

    // Archive from both /derbomon and /derbomonadmin — never delete Firestore documents or Cloud Storage files.
    await firestore.updateDoc(docRef, {
      deleted: true,
      deletedAt: firestore.serverTimestamp(),
      hidden: true,
      hiddenAt: firestore.serverTimestamp(),
    });

    const nowIso = new Date(this.now()).toISOString();
    return firestoreDocToBachelormon(monId, {
      ...snap.data(),
      deleted: true,
      deletedAt: nowIso,
      hidden: true,
      hiddenAt: nowIso,
    });
  }

  async _startBachelormonSnapshotListener() {
    if (this._destroyed || this._bachelormonUnsub || this._bachelormonSnapshotStarting) {
      return;
    }
    this._bachelormonSnapshotStarting = true;

    try {
      const { db, firestore } = await this._ensureReady();
      if (this._destroyed || this.bachelormonListeners.size === 0) {
        return;
      }

      const colRef = firestore.collection(db, this.bachelormonCollectionName);
      this._bachelormonUnsub = firestore.onSnapshot(
        colRef,
        (snapshot) => {
          const items = this._snapshotToBachelormons(snapshot);
          for (const listener of this.bachelormonListeners) {
            try {
              listener(items);
            } catch (err) {
              console.error('Bachelormon Firebase listener failed:', err);
            }
          }
        },
        (error) => {
          console.error('Bachelormon Firestore snapshot error:', error);
          for (const onError of this.bachelormonErrorListeners) {
            try {
              onError(error);
            } catch {
              // Ignore observer errors.
            }
          }
        }
      );
    } catch (error) {
      console.error('Failed to start Bachelormon Firestore listener:', error);
      for (const onError of this.bachelormonErrorListeners) {
        try {
          onError(error);
        } catch {
          // Ignore observer errors.
        }
      }
    } finally {
      this._bachelormonSnapshotStarting = false;
    }
  }

  _stopBachelormonSnapshotListener() {
    if (this._bachelormonUnsub) {
      try {
        this._bachelormonUnsub();
      } catch {
        // Ignore cleanup errors.
      }
      this._bachelormonUnsub = null;
    }
  }

  subscribeBachelormons(listener, onError) {
    if (typeof listener !== 'function') {
      throw new StorageValidationError('subscribeBachelormons requires a function listener.');
    }

    this.bachelormonListeners.add(listener);
    if (typeof onError === 'function') {
      this.bachelormonErrorListeners.add(onError);
    }

    this._startBachelormonSnapshotListener();

    return () => {
      this.bachelormonListeners.delete(listener);
      if (typeof onError === 'function') {
        this.bachelormonErrorListeners.delete(onError);
      }
      if (this.bachelormonListeners.size === 0) {
        this._stopBachelormonSnapshotListener();
      }
    };
  }

  destroy() {
    this._destroyed = true;
    this._stopSnapshotListener();
    this._stopBachelormonSnapshotListener();
    this.listeners.clear();
    this.errorListeners.clear();
    this.bachelormonListeners.clear();
    this.bachelormonErrorListeners.clear();
  }
}
