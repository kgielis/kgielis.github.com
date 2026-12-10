/**
 * Derbomon catalog and progress helpers.
 * Shared by both /derbomon and /derbomonadmin.
 */

export const TILE_STATUS = Object.freeze({
  EMPTY: 'empty',
  PENDING: 'pending',
  VALIDATED: 'validated',
  INVALIDATED: 'invalidated',
});

export const VALID_TILE_STATUSES = new Set(Object.values(TILE_STATUS));

export const DERBOMONS = Object.freeze([
  {
    id: 'jellechu',
    number: 1,
    name: 'Jellechu',
    caption: 'Catch him full of energy.',
  },
  {
    id: 'derbasaur',
    number: 2,
    name: 'Derbasaur',
    caption: 'Find him in his natural habitat (a bar).',
  },
  {
    id: 'jellepuff',
    number: 3,
    name: 'Jellepuff',
    caption: 'With a safke',
  },
  {
    id: 'derbduck',
    number: 4,
    name: 'Derbduck',
    caption: 'A truly confused look.',
  },
  {
    id: 'derbkarp',
    number: 5,
    name: 'Derbkarp',
    caption: 'Capture him flopping (on the floor or elsewhere).',
  },
  {
    id: 'derbizard',
    number: 6,
    name: 'Derbizard',
    caption: 'At peak drunk power.',
  },
  {
    id: 'jelletwo',
    number: 7,
    name: 'Jelletwo',
    caption: 'A pose that shows false confidence.',
  },
  {
    id: 'slowderb',
    number: 8,
    name: 'Slowderb',
    caption: 'Completely zoned out.',
  },
  {
    id: 'derblax',
    number: 9,
    name: 'Derblax',
    caption: 'Lying down, no energy left.',
  },
  {
    id: 'derbtoise',
    number: 10,
    name: 'Derbtoise',
    caption: 'Double-fisting drinks.',
  },
  {
    id: 'jellemander',
    number: 11,
    name: 'Jellemander',
    caption: 'A small but fiery moment.',
  },
  {
    id: 'jellengar',
    number: 12,
    name: 'Jellengar',
    caption: 'A sneaky or shady look.',
  },
  {
    id: 'derbchamp',
    number: 13,
    name: 'Derbchamp',
    caption: 'A (very) strong pose.',
  },
  {
    id: 'derbados',
    number: 14,
    name: 'Derbados',
    caption: 'A wild, out-of-control moment.',
  },
  {
    id: 'jellebuff',
    number: 15,
    name: 'Jellebuff',
    caption: 'After too much food or drink.',
  },
]);

export const DERBOMON_BY_ID = new Map(DERBOMONS.map((entry) => [entry.id, entry]));

export const DERBOMON_IDS = Object.freeze(DERBOMONS.map((entry) => entry.id));

export const DERBOMON_COUNT = DERBOMONS.length;

/**
 * Create a clean default record for a tile ID.
 * Supports both local Blob objects (IndexedDB MVP) and remote URLs (Firebase HEPH-8).
 * @param {string} id
 */
export function createEmptyTile(id) {
  return {
    id,
    status: TILE_STATUS.EMPTY,
    locked: false,
    displayBlob: null,
    originalBlob: null,
    displayUrl: null,
    originalUrl: null,
    webPath: null,
    originalPath: null,
    photoMeta: null,
    updatedAt: null,
  };
}

/**
 * Whether a tile currently holds a displayable photo.
 * @param {ReturnType<typeof createEmptyTile> | null | undefined} tile
 */
export function tileHasPhoto(tile) {
  return Boolean(tile && (tile.displayBlob || tile.displayUrl));
}

/**
 * Compute Pokédex completion and review statistics across all 15 Derbomons.
 * Percentage reflects validated Derbomons only: Math.round((validated / 15) * 100).
 * @param {Record<string, ReturnType<typeof createEmptyTile>>} tilesById
 */
export function computeProgress(tilesById) {
  let validated = 0;
  let pending = 0;
  let invalidated = 0;
  let empty = 0;
  let locked = 0;

  for (const item of DERBOMONS) {
    const tile = tilesById?.[item.id] ?? createEmptyTile(item.id);
    const hasPhoto = tileHasPhoto(tile);

    if (tile.locked) {
      locked += 1;
    }

    if (!hasPhoto || tile.status === TILE_STATUS.EMPTY) {
      empty += 1;
    } else if (tile.status === TILE_STATUS.VALIDATED) {
      validated += 1;
    } else if (tile.status === TILE_STATUS.INVALIDATED) {
      invalidated += 1;
    } else {
      pending += 1;
    }
  }

  const total = DERBOMON_COUNT;
  const uploaded = validated + pending + invalidated;
  const percent = total > 0 ? Math.round((validated / total) * 100) : 0;

  return {
    total,
    validated,
    pending,
    invalidated,
    empty,
    locked,
    uploaded,
    percent,
  };
}
