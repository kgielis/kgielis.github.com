import {
  DERBOMONS,
  TILE_STATUS,
  computeProgress,
  createEmptyTile,
  tileHasPhoto,
} from './catalog.js';
import { createStorageAdapter } from './storage.js';
import {
  BlobUrlManager,
  createCameraIcon,
  createConfirmDialog,
  createExpandIcon,
  createLightbox,
  createPokeballIcon,
  createTileBadgeCluster,
  createToaster,
  downloadOriginalPhoto,
  el,
  formatBytes,
  formatShortTime,
  getStatusDisplayText,
} from './ui.js';

const FILTERS = Object.freeze([
  { id: 'all', label: 'All' },
  { id: TILE_STATUS.PENDING, label: 'Pending' },
  { id: TILE_STATUS.VALIDATED, label: 'Validated' },
  { id: TILE_STATUS.INVALIDATED, label: 'Invalidated' },
  { id: TILE_STATUS.EMPTY, label: 'Empty' },
]);

function matchesFilter(tile, filterId) {
  if (filterId === 'all') {
    return true;
  }
  const hasPhoto = tileHasPhoto(tile);
  if (filterId === TILE_STATUS.EMPTY) {
    return !hasPhoto || tile.status === TILE_STATUS.EMPTY;
  }
  return hasPhoto && tile.status === filterId;
}

function initAdmin() {
  const summaryEl = document.getElementById('admin-summary');
  const progressBarEl = document.getElementById('admin-bar-validated');
  const progressTitleEl = document.getElementById('admin-progress-title');
  const progressSubEl = document.getElementById('admin-progress-sub');
  const tabsEl = document.getElementById('admin-filter-tabs');
  const gridEl = document.getElementById('admin-grid');
  const syncPillEl = document.getElementById('admin-sync-pill');
  const syncLabelEl = document.getElementById('admin-sync-label');
  const boardLinkEl = document.getElementById('admin-board-link');

  if (!gridEl || !summaryEl || !tabsEl) {
    return;
  }

  const storage = createStorageAdapter();
  const isLocalDriver = storage.driverName === 'indexeddb';
  if (syncLabelEl) {
    syncLabelEl.textContent = isLocalDriver ? 'Local Sync (?storage=local)' : 'Live Cloud Sync';
  }
  if (syncPillEl) {
    syncPillEl.classList.toggle('sync-pill--local', isLocalDriver);
  }
  if (boardLinkEl && isLocalDriver) {
    boardLinkEl.setAttribute('href', '../derbomon/?storage=local');
  }

  const blobUrls = new BlobUrlManager();
  const toaster = createToaster();
  const lightbox = createLightbox();
  const confirmDialog = createConfirmDialog();

  let tilesById = {};
  let activeFilter = 'all';
  const busyIds = new Set();
  const downloadingIds = new Set();

  async function runTileAction(derbomon, actionFn, successMsg) {
    if (busyIds.has(derbomon.id)) {
      return;
    }
    busyIds.add(derbomon.id);
    renderGrid();

    try {
      await actionFn();
      if (successMsg) {
        toaster.show(successMsg, 'success');
      }
    } catch (error) {
      toaster.show(error?.message || `Action failed for ${derbomon.name}.`, 'error');
      await refreshFromStorage();
    } finally {
      busyIds.delete(derbomon.id);
      renderGrid();
    }
  }

  function renderSummary(progress) {
    if (progressTitleEl) {
      progressTitleEl.textContent = `${progress.percent}% caught (${progress.validated}/${progress.total} validated)`;
    }
    if (progressSubEl) {
      progressSubEl.textContent = `${progress.pending} pending • ${progress.invalidated} invalidated • ${progress.locked} locked`;
    }
    if (progressBarEl) {
      progressBarEl.style.width = `${progress.percent}%`;
    }

    const cards = [
      {
        label: 'Validated',
        value: `${progress.validated}/${progress.total} (${progress.percent}%)`,
        filter: TILE_STATUS.VALIDATED,
      },
      {
        label: 'Pending (?)',
        value: String(progress.pending),
        filter: TILE_STATUS.PENDING,
      },
      {
        label: 'Invalidated (✕)',
        value: String(progress.invalidated),
        filter: TILE_STATUS.INVALIDATED,
      },
      {
        label: 'Locked (🔒)',
        value: String(progress.locked),
        filter: null,
      },
      {
        label: 'Empty',
        value: String(progress.empty),
        filter: TILE_STATUS.EMPTY,
      },
    ];

    summaryEl.replaceChildren(
      ...cards.map((item) => {
        if (!item.filter) {
          return el('div', { className: 'summary-stat summary-stat--static' }, [
            el('span', { className: 'summary-stat__label', text: item.label }),
            el('span', { className: 'summary-stat__value', text: item.value }),
          ]);
        }

        return el(
          'button',
          {
            type: 'button',
            className: 'summary-stat',
            onClick: () => {
              activeFilter = item.filter;
              renderTabs(progress);
              renderGrid();
            },
          },
          [
            el('span', { className: 'summary-stat__label', text: item.label }),
            el('span', { className: 'summary-stat__value', text: item.value }),
          ]
        );
      })
    );
  }

  function renderTabs(progress) {
    const counts = {
      all: progress.total,
      [TILE_STATUS.PENDING]: progress.pending,
      [TILE_STATUS.VALIDATED]: progress.validated,
      [TILE_STATUS.INVALIDATED]: progress.invalidated,
      [TILE_STATUS.EMPTY]: progress.empty,
    };

    tabsEl.replaceChildren(
      ...FILTERS.map((filter) => {
        const isActive = activeFilter === filter.id;
        return el(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': String(isActive),
            className: isActive ? 'filter-tab filter-tab--active' : 'filter-tab',
            onClick: () => {
              activeFilter = filter.id;
              renderTabs(progress);
              renderGrid();
            },
          },
          [
            el('span', { text: filter.label }),
            el('span', {
              className: 'filter-tab__count',
              text: String(counts[filter.id] ?? 0),
            }),
          ]
        );
      })
    );
  }

  function buildReviewCard(derbomon) {
    const tile = tilesById[derbomon.id] ?? createEmptyTile(derbomon.id);
    const displayUrl = blobUrls.resolve(tile);
    const hasPhoto = tileHasPhoto(tile) && Boolean(displayUrl);
    const isBusy = busyIds.has(derbomon.id);
    const isDownloading = downloadingIds.has(derbomon.id);

    const triggerDownload = async () => {
      if (downloadingIds.has(derbomon.id)) {
        return;
      }
      downloadingIds.add(derbomon.id);
      renderGrid();
      try {
        const started = await downloadOriginalPhoto(derbomon, tile);
        if (!started) {
          toaster.show('No original image available for download.', 'error');
        }
      } catch (error) {
        toaster.show(error?.message || `Failed to download ${derbomon.name} original.`, 'error');
      } finally {
        downloadingIds.delete(derbomon.id);
        renderGrid();
      }
    };

    const mediaChildren = [
      hasPhoto
        ? el(
            'button',
            {
              type: 'button',
              className: 'photo-slot-btn photo-slot-btn--filled',
              'aria-label': `Preview ${derbomon.name} photo`,
              onClick: () =>
                lightbox.open({
                  derbomon,
                  tile,
                  imageUrl: displayUrl,
                  onReplace: null,
                  onDownloadOriginal: triggerDownload,
                }),
            },
            [
              el('img', {
                className: 'photo-slot-img',
                src: displayUrl,
                alt: `${derbomon.name} — ${derbomon.caption}`,
                loading: 'lazy',
              }),
              el('span', { className: 'expand-pill', 'aria-hidden': 'true' }, [
                createExpandIcon(),
              ]),
            ]
          )
        : el(
            'div',
            {
              className: 'photo-slot-btn photo-slot-btn--empty',
              'aria-label': `${derbomon.name} has no photo yet`,
            },
            [
              createCameraIcon(),
              el('span', { className: 'photo-slot__hint', text: 'No photo yet' }),
            ]
          ),
    ];

    const badgeCluster = createTileBadgeCluster(tile);
    if (badgeCluster.childElementCount > 0) {
      badgeCluster.classList.add('tile-badges--overlay');
      mediaChildren.push(badgeCluster);
    }

    const metaParts = [];
    if (tile.photoMeta?.width && tile.photoMeta?.height) {
      metaParts.push(`${tile.photoMeta.width}×${tile.photoMeta.height}`);
    }
    if (tile.photoMeta?.compressedSize) {
      metaParts.push(`${formatBytes(tile.photoMeta.compressedSize)} web`);
    }
    if (tile.photoMeta?.originalSize) {
      metaParts.push(`${formatBytes(tile.photoMeta.originalSize)} orig`);
    }
    if (tile.updatedAt) {
      metaParts.push(formatShortTime(tile.updatedAt));
    }

    const validateBtn = el('button', {
      type: 'button',
      className:
        hasPhoto && tile.status === TILE_STATUS.VALIDATED
          ? 'ctrl-btn ctrl-btn--validate ctrl-btn--active'
          : 'ctrl-btn ctrl-btn--validate',
      disabled: !hasPhoto || isBusy,
      title: 'Validate photo and lock tile',
      text: '✓ Validate',
      onClick: () =>
        runTileAction(
          derbomon,
          () => storage.updateTile(derbomon.id, { status: TILE_STATUS.VALIDATED, locked: true }),
          `${derbomon.name} validated and locked.`
        ),
    });

    const invalidateBtn = el('button', {
      type: 'button',
      className:
        hasPhoto && tile.status === TILE_STATUS.INVALIDATED
          ? 'ctrl-btn ctrl-btn--invalidate ctrl-btn--active'
          : 'ctrl-btn ctrl-btn--invalidate',
      disabled: !hasPhoto || isBusy,
      title: 'Invalidate photo and unlock for replacement',
      text: '✕ Invalidate',
      onClick: () =>
        runTileAction(
          derbomon,
          () => storage.updateTile(derbomon.id, { status: TILE_STATUS.INVALIDATED, locked: false }),
          `${derbomon.name} invalidated and unlocked for re-upload.`
        ),
    });

    const pendingBtn = el('button', {
      type: 'button',
      className:
        hasPhoto && tile.status === TILE_STATUS.PENDING
          ? 'ctrl-btn ctrl-btn--pending ctrl-btn--active'
          : 'ctrl-btn ctrl-btn--pending',
      disabled: !hasPhoto || isBusy,
      title: 'Reset status to pending (?)',
      text: '? Pending',
      onClick: () =>
        runTileAction(
          derbomon,
          () => storage.updateTile(derbomon.id, { status: TILE_STATUS.PENDING }),
          `${derbomon.name} marked unvalidated (?).`
        ),
    });

    const lockBtn = el('button', {
      type: 'button',
      className: tile.locked
        ? 'ctrl-btn ctrl-btn--lock ctrl-btn--active'
        : 'ctrl-btn ctrl-btn--lock',
      disabled: isBusy,
      title: tile.locked ? 'Unlock tile so visitors can upload' : 'Lock tile to prevent overrides',
      text: tile.locked ? '🔓 Unlock' : '🔒 Lock',
      onClick: () =>
        runTileAction(
          derbomon,
          () => storage.updateTile(derbomon.id, { locked: !tile.locked }),
          `${derbomon.name} ${tile.locked ? 'unlocked' : 'locked'}.`
        ),
    });

    const removeBtn = el('button', {
      type: 'button',
      className: 'ctrl-btn ctrl-btn--remove',
      disabled: !hasPhoto || isBusy,
      title: 'Clear photo and reset tile to empty',
      text: '🗑 Remove',
      onClick: async () => {
        const confirmed = await confirmDialog.confirm({
          title: `Clear ${derbomon.name} photo?`,
          message: isLocalDriver
            ? 'This clears both the web preview and untouched original photo from local storage and resets the tile to empty.'
            : 'This clears the tile back to empty on the live board. Previously uploaded original photos remain archived in Cloud Storage.',
          confirmLabel: 'Clear tile',
        });
        if (!confirmed) {
          return;
        }
        await runTileAction(
          derbomon,
          () => storage.deletePhoto(derbomon.id),
          `${derbomon.name} cleared back to empty.`
        );
      },
    });

    const hasOriginal = Boolean(tile.originalBlob || tile.originalUrl || hasPhoto);
    const downloadBtn = el('button', {
      type: 'button',
      className: 'ctrl-btn ctrl-btn--download',
      disabled: !hasPhoto || !hasOriginal || isBusy || isDownloading,
      title: 'Download untouched original-resolution photo',
      text: isDownloading ? '⬇ Downloading…' : '⬇ Download original',
      onClick: triggerDownload,
    });

    return el(
      'article',
      {
        className: 'admin-card',
        dataset: { derbomonId: derbomon.id, status: tile.status, locked: String(tile.locked) },
      },
      [
        el('div', { className: 'admin-card__inner' }, [
          el('div', { className: 'derbo-card__header' }, [
            el('div', { className: 'derbo-card__title-group' }, [
              createPokeballIcon(),
              el('h2', {
                className: 'derbo-card__name',
                text: `#${String(derbomon.number).padStart(2, '0')} ${derbomon.name}`,
              }),
            ]),
          ]),
          el('div', { className: 'derbo-card__media' }, mediaChildren),
          el('p', { className: 'derbo-card__caption', text: derbomon.caption }),
          el('div', { className: 'admin-card__meta-row' }, [
            el('span', { className: 'admin-card__status-text', text: getStatusDisplayText(tile) }),
            el('span', { text: metaParts.join(' • ') || 'Awaiting upload' }),
          ]),
          el('div', { className: 'admin-controls' }, [validateBtn, invalidateBtn, pendingBtn]),
          el('div', { className: 'admin-controls__secondary' }, [lockBtn, removeBtn]),
          el('div', { className: 'admin-controls__download' }, [downloadBtn]),
        ]),
      ]
    );
  }

  function renderGrid() {
    const filtered = DERBOMONS.filter((derbomon) => {
      const tile = tilesById[derbomon.id] ?? createEmptyTile(derbomon.id);
      return matchesFilter(tile, activeFilter);
    });

    if (filtered.length === 0) {
      gridEl.replaceChildren(
        el('div', {
          className: 'admin-empty-state',
          text: `No Derbomons match the "${activeFilter}" filter right now.`,
        })
      );
      return;
    }

    gridEl.replaceChildren(...filtered.map((derbomon) => buildReviewCard(derbomon)));
  }

  function renderAll() {
    const progress = computeProgress(tilesById);
    renderSummary(progress);
    renderTabs(progress);
    renderGrid();
    lightbox.sync(tilesById, (tile) => blobUrls.resolve(tile), {
      getDownloadHandler: (derbomon, tile) => async () => {
        try {
          const started = await downloadOriginalPhoto(derbomon, tile);
          if (!started) {
            toaster.show('No original image available for download.', 'error');
          }
        } catch (error) {
          toaster.show(error?.message || `Failed to download ${derbomon.name} original.`, 'error');
        }
      },
    });
  }

  async function refreshFromStorage() {
    try {
      tilesById = await storage.getAll();
      renderAll();
    } catch (error) {
      toaster.show(error?.message || 'Failed to load Derbomon admin state.', 'error');
    }
  }

  const unsubscribe = storage.subscribe(
    (nextTiles) => {
      tilesById = nextTiles;
      renderAll();
    },
    (error) => {
      toaster.show(error?.message || 'Lost connection to live board sync.', 'error');
    }
  );

  window.addEventListener('pagehide', () => {
    unsubscribe();
    blobUrls.dispose();
    if (typeof storage.destroy === 'function') {
      storage.destroy();
    }
  });

  renderAll();
  refreshFromStorage();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdmin);
} else {
  initAdmin();
}
