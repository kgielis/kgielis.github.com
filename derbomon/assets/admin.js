import {
  DERBOMONS,
  TILE_STATUS,
  computeProgress,
  createEmptyTile,
  tileHasPhoto,
} from './catalog.js';
import {
  clearAdminUnlock,
  isAdminUnlocked,
  rememberAdminUnlock,
  verifyPasscode,
} from './admin-gate.js';
import { createStorageAdapter, resolveStorageDriver } from './storage.js';
import {
  BlobUrlManager,
  createCameraIcon,
  createConfirmDialog,
  createExpandIcon,
  createGreatBallIcon,
  createLightbox,
  createPokeballIcon,
  createTileBadgeCluster,
  createToaster,
  downloadOriginalPhoto,
  el,
  formatBytes,
  formatShortTime,
  formatTimestamp,
  getStatusDisplayText,
  openOriginalPhoto,
} from './ui.js';

const FILTERS = Object.freeze([
  { id: 'all', label: 'All' },
  { id: TILE_STATUS.PENDING, label: 'Pending' },
  { id: TILE_STATUS.VALIDATED, label: 'Validated' },
  { id: TILE_STATUS.INVALIDATED, label: 'Invalidated' },
  { id: TILE_STATUS.EMPTY, label: 'Empty' },
]);

const BACHELORMON_FILTERS = Object.freeze([
  { id: 'all', label: 'All' },
  { id: 'visible', label: 'Visible' },
  { id: 'hidden', label: 'Hidden' },
]);

function matchesBachelormonFilter(mon, filterId) {
  if (filterId === 'visible') {
    return mon.hidden !== true;
  }
  if (filterId === 'hidden') {
    return mon.hidden === true;
  }
  return true;
}

function bachelormonDownloadMeta(mon) {
  const safeSlug = String(mon?.name || mon?.id || 'bachelormon')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || mon.id;
  return {
    id: mon.id,
    name: mon.name,
    downloadPrefix: `bachelormon-${safeSlug}`,
  };
}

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

function startAdminSession({ toaster, lightbox, confirmDialog }) {
  const summaryEl = document.getElementById('admin-summary');
  const progressBarEl = document.getElementById('admin-bar-validated');
  const progressTitleEl = document.getElementById('admin-progress-title');
  const progressSubEl = document.getElementById('admin-progress-sub');
  const tabsEl = document.getElementById('admin-filter-tabs');
  const gridEl = document.getElementById('admin-grid');
  const derbomonsSectionEl = document.getElementById('admin-derbomons-section');
  const bachelormonsSectionEl = document.getElementById('admin-bachelormons-section');
  const tabDerbomonsEl = document.getElementById('admin-tab-derbomons');
  const tabBachelormonsEl = document.getElementById('admin-tab-bachelormons');
  const tabDerbomonsCountEl = document.getElementById('admin-tab-derbomons-count');
  const tabBachelormonsCountEl = document.getElementById('admin-tab-bachelormons-count');
  const bachelormonBadgeEl = document.getElementById('admin-bachelormons-badge');
  const bachelormonBadgeTextEl = document.getElementById('admin-bachelormons-badge-text');
  const bachelormonStatsEl = document.getElementById('admin-bachelormons-stats');
  const bachelormonTabsEl = document.getElementById('admin-bachelormon-tabs');
  const bachelormonGridEl = document.getElementById('admin-bachelormon-grid');
  const syncPillEl = document.getElementById('admin-sync-pill');
  const syncLabelEl = document.getElementById('admin-sync-label');
  const boardLinkEl = document.getElementById('admin-board-link');

  if (!gridEl || !summaryEl || !tabsEl) {
    return null;
  }

  let active = true;
  let activeSection =
    window.location.hash === '#admin-bachelormons-section' ? 'bachelormons' : 'derbomons';

  function setActiveSection(nextSection, { focusTab = false } = {}) {
    activeSection = nextSection === 'bachelormons' ? 'bachelormons' : 'derbomons';
    const isDerbomons = activeSection === 'derbomons';

    if (tabDerbomonsEl) {
      tabDerbomonsEl.classList.toggle('admin-section-tab--active', isDerbomons);
      tabDerbomonsEl.setAttribute('aria-selected', String(isDerbomons));
      if (focusTab && isDerbomons) {
        tabDerbomonsEl.focus();
      }
    }
    if (tabBachelormonsEl) {
      tabBachelormonsEl.classList.toggle('admin-section-tab--active', !isDerbomons);
      tabBachelormonsEl.setAttribute('aria-selected', String(!isDerbomons));
      if (focusTab && !isDerbomons) {
        tabBachelormonsEl.focus();
      }
    }
    if (derbomonsSectionEl) {
      derbomonsSectionEl.hidden = !isDerbomons;
    }
    if (bachelormonsSectionEl) {
      bachelormonsSectionEl.hidden = isDerbomons;
    }
  }

  const onDerbomonsTabClick = () => setActiveSection('derbomons');
  const onBachelormonsTabClick = () => setActiveSection('bachelormons');
  const onBachelormonBadgeClick = (event) => {
    event.preventDefault();
    setActiveSection('bachelormons');
    tabBachelormonsEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const onSectionHashChange = () => {
    if (window.location.hash === '#admin-bachelormons-section') {
      setActiveSection('bachelormons');
    }
  };

  if (tabDerbomonsCountEl) {
    tabDerbomonsCountEl.textContent = String(DERBOMONS.length);
  }
  tabDerbomonsEl?.addEventListener('click', onDerbomonsTabClick);
  tabBachelormonsEl?.addEventListener('click', onBachelormonsTabClick);
  bachelormonBadgeEl?.addEventListener('click', onBachelormonBadgeClick);
  window.addEventListener('hashchange', onSectionHashChange);
  setActiveSection(activeSection);
  const storage = createStorageAdapter();
  const isLocalDriver = storage.driverName === 'indexeddb';
  if (syncLabelEl) {
    syncLabelEl.textContent = isLocalDriver ? 'Local Sync (?storage=local)' : 'Live Cloud Sync';
  }
  if (syncPillEl) {
    syncPillEl.classList.toggle('sync-pill--local', isLocalDriver);
  }
  if (boardLinkEl) {
    boardLinkEl.setAttribute('href', isLocalDriver ? '../derbomon/?storage=local' : '../derbomon/');
  }

  const blobUrls = new BlobUrlManager();
  const bachelormonBlobUrls = new BlobUrlManager();

  let tilesById = {};
  let bachelormons = [];
  let activeFilter = 'all';
  let activeBachelormonFilter = 'all';
  const busyIds = new Set();
  const downloadingIds = new Set();
  const bachelormonBusyIds = new Set();
  const bachelormonDownloadingIds = new Set();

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
              el('h3', {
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

  async function runBachelormonAction(mon, actionFn, successMsg) {
    if (bachelormonBusyIds.has(mon.id)) {
      return;
    }
    bachelormonBusyIds.add(mon.id);
    renderBachelormonGrid();

    try {
      await actionFn();
      if (successMsg) {
        toaster.show(successMsg, 'success');
      }
    } catch (error) {
      toaster.show(error?.message || `Action failed for ${mon.name}.`, 'error');
      await refreshBachelormonsFromStorage();
    } finally {
      bachelormonBusyIds.delete(mon.id);
      renderBachelormonGrid();
    }
  }

  async function triggerBachelormonDownload(mon) {
    if (bachelormonDownloadingIds.has(mon.id)) {
      return;
    }
    bachelormonDownloadingIds.add(mon.id);
    renderBachelormonGrid();
    try {
      const started = await downloadOriginalPhoto(bachelormonDownloadMeta(mon), mon);
      if (!started) {
        toaster.show('No original image available for download.', 'error');
      }
    } catch (error) {
      toaster.show(error?.message || `Failed to download ${mon.name} original.`, 'error');
    } finally {
      bachelormonDownloadingIds.delete(mon.id);
      renderBachelormonGrid();
    }
  }

  function triggerBachelormonOpenOriginal(mon) {
    const opened = openOriginalPhoto(mon);
    if (!opened) {
      toaster.show('No original image available to open.', 'error');
    }
  }

  function getModeratedBachelormons() {
    return bachelormons.filter((mon) => mon && mon.deleted !== true);
  }

  function renderBachelormonHeaderAndTabs() {
    const moderated = getModeratedBachelormons();
    const activeCount = moderated.filter((mon) => mon.hidden !== true).length;
    const hiddenCount = moderated.length - activeCount;

    if (bachelormonBadgeTextEl) {
      bachelormonBadgeTextEl.textContent =
        activeCount === 1 ? '1 Bachelormon' : `${activeCount} Bachelormons`;
    }

    if (tabBachelormonsCountEl) {
      tabBachelormonsCountEl.textContent = String(moderated.length);
    }

    if (bachelormonStatsEl) {
      bachelormonStatsEl.textContent = `${activeCount} active • ${hiddenCount} hidden`;
    }

    if (!bachelormonTabsEl) {
      return;
    }

    const counts = {
      all: moderated.length,
      visible: activeCount,
      hidden: hiddenCount,
    };

    bachelormonTabsEl.replaceChildren(
      ...BACHELORMON_FILTERS.map((filter) => {
        const isActive = activeBachelormonFilter === filter.id;
        return el(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': String(isActive),
            className: isActive ? 'filter-tab filter-tab--active' : 'filter-tab',
            onClick: () => {
              activeBachelormonFilter = filter.id;
              renderBachelormonHeaderAndTabs();
              renderBachelormonGrid();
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

  function buildBachelormonAdminCard(mon) {
    const displayUrl = bachelormonBlobUrls.resolve(mon);
    const hasPhoto = Boolean(displayUrl);
    const isBusy = bachelormonBusyIds.has(mon.id);
    const isDownloading = bachelormonDownloadingIds.has(mon.id);
    const isHidden = mon.hidden === true;

    const mediaChildren = [
      hasPhoto
        ? el(
            'button',
            {
              type: 'button',
              className: 'photo-slot-btn photo-slot-btn--filled',
              'aria-label': `Preview ${mon.name} photo`,
              onClick: () =>
                lightbox.open({
                  kind: 'bachelormon',
                  bachelormon: mon,
                  imageUrl: displayUrl,
                  onOpenOriginal: () => triggerBachelormonOpenOriginal(mon),
                  onDownloadOriginal: () => triggerBachelormonDownload(mon),
                }),
            },
            [
              el('img', {
                className: 'photo-slot-img',
                src: displayUrl,
                alt: mon.caption ? `${mon.name} — ${mon.caption}` : mon.name,
                loading: 'lazy',
              }),
              el('span', { className: 'expand-pill', 'aria-hidden': 'true' }, [
                createExpandIcon(),
              ]),
            ]
          )
        : el('div', { className: 'photo-slot-btn photo-slot-btn--empty' }, [
            createCameraIcon(),
            el('span', { className: 'photo-slot__hint', text: 'Photo unavailable' }),
          ]),
    ];

    if (isHidden) {
      mediaChildren.push(
        el('div', { className: 'tile-badges tile-badges--overlay' }, [
          el('span', {
            className: 'bachelormon-pill-badge bachelormon-pill-badge--hidden',
            text: 'Hidden from site',
          }),
        ])
      );
    }

    const metaParts = [];
    if (mon.photoMeta?.originalSize) {
      metaParts.push(`${formatBytes(mon.photoMeta.originalSize)} orig`);
    }
    if (mon.createdAt) {
      metaParts.push(`Added ${formatTimestamp(mon.createdAt)}`);
    }
    if (isHidden && mon.hiddenAt) {
      metaParts.push(`Hidden ${formatTimestamp(mon.hiddenAt)}`);
    }

    const toggleVisibilityBtn = isHidden
      ? el('button', {
          type: 'button',
          className: 'ctrl-btn ctrl-btn--restore',
          disabled: isBusy,
          title: 'Show this Bachelormon on /derbomon again',
          text: '↩ Restore',
          onClick: () =>
            runBachelormonAction(
              mon,
              () => storage.setBachelormonHidden(mon.id, false),
              `${mon.name} restored to /derbomon.`
            ),
        })
      : el('button', {
          type: 'button',
          className: 'ctrl-btn ctrl-btn--hide',
          disabled: isBusy,
          title: 'Hide from /derbomon (reversible anytime)',
          text: 'Hide',
          onClick: () =>
            runBachelormonAction(
              mon,
              () => storage.setBachelormonHidden(mon.id, true),
              `${mon.name} hidden from /derbomon.`
            ),
        });

    const deleteBtn = el('button', {
      type: 'button',
      className: 'ctrl-btn ctrl-btn--remove',
      disabled: isBusy,
      title: 'Delete from /derbomon and /derbomonadmin (keeps photo archived in Firebase)',
      text: '🗑 Delete',
      onClick: async () => {
        const confirmed = await confirmDialog.confirm({
          title: `Delete "${mon.name}" from the admin portal?`,
          message: isLocalDriver
            ? 'This removes the Bachelormon from both /derbomon and /derbomonadmin while keeping the record and original photo saved in local storage.'
            : 'This removes the Bachelormon from both /derbomon and /derbomonadmin while keeping the Firestore record and both original & web photos saved in Firebase.',
          confirmLabel: 'Delete',
        });
        if (!confirmed) {
          return;
        }
        await runBachelormonAction(
          mon,
          () => storage.archiveBachelormon(mon.id),
          isLocalDriver
            ? `${mon.name} deleted from portal (archived in local storage).`
            : `${mon.name} deleted from portal (archived in Firebase).`
        );
      },
    });

    const hasOriginal = Boolean(mon.originalBlob || mon.originalUrl || hasPhoto);
    const openOriginalBtn = el('button', {
      type: 'button',
      className: 'ctrl-btn ctrl-btn--download',
      disabled: !hasOriginal || isBusy,
      title: 'Open untouched full-resolution original in a new tab',
      text: '↗ Open original',
      onClick: () => triggerBachelormonOpenOriginal(mon),
    });

    const downloadBtn = el('button', {
      type: 'button',
      className: 'ctrl-btn ctrl-btn--download',
      disabled: !hasOriginal || isBusy || isDownloading,
      title: 'Download untouched full-resolution original photo',
      text: isDownloading ? '⬇ Downloading…' : '⬇ Download original',
      onClick: () => triggerBachelormonDownload(mon),
    });

    const cardClasses = ['admin-card', 'admin-card--bachelormon'];
    if (isHidden) {
      cardClasses.push('admin-card--bachelormon-hidden');
    }

    return el(
      'article',
      {
        className: cardClasses.join(' '),
        dataset: { bachelormonId: mon.id, hidden: String(isHidden) },
      },
      [
        el('div', { className: 'admin-card__inner admin-card__inner--bachelormon' }, [
          el('div', { className: 'derbo-card__header' }, [
            el('div', { className: 'derbo-card__title-group' }, [
              createGreatBallIcon(),
              el('h3', {
                className: 'derbo-card__name',
                text: mon.name,
              }),
            ]),
            el('span', {
              className: isHidden
                ? 'bachelormon-pill-badge bachelormon-pill-badge--hidden'
                : 'bachelormon-pill-badge',
              text: isHidden ? 'Hidden' : 'Visible',
            }),
          ]),
          el('div', { className: 'derbo-card__media' }, mediaChildren),
          el('p', {
            className: mon.caption
              ? 'derbo-card__caption'
              : 'derbo-card__caption bachelormon-card__caption--empty',
            text: mon.caption || 'No caption provided',
          }),
          el('div', { className: 'admin-card__meta-row' }, [
            el('span', {
              className: 'admin-card__status-text',
              text: isHidden ? 'Hidden from /derbomon' : 'Live on /derbomon',
            }),
            el('span', { text: metaParts.join(' • ') }),
          ]),
          el('div', { className: 'admin-controls__secondary' }, [toggleVisibilityBtn, deleteBtn]),
          el('div', { className: 'admin-controls__secondary' }, [openOriginalBtn, downloadBtn]),
        ]),
      ]
    );
  }

  function renderBachelormonGrid() {
    if (!bachelormonGridEl) {
      return;
    }

    const moderated = getModeratedBachelormons();
    bachelormonBlobUrls.prune(moderated.map((mon) => mon.id));

    const filtered = moderated.filter((mon) =>
      matchesBachelormonFilter(mon, activeBachelormonFilter)
    );

    if (filtered.length === 0) {
      const emptyMessage =
        moderated.length === 0
          ? 'No Bachelormons have been submitted yet.'
          : activeBachelormonFilter === 'hidden'
            ? 'No hidden Bachelormons right now.'
            : activeBachelormonFilter === 'visible'
              ? 'No visible Bachelormons right now.'
              : 'No Bachelormons match this filter.';
      bachelormonGridEl.replaceChildren(
        el('div', {
          className: 'admin-empty-state',
          text: emptyMessage,
        })
      );
      return;
    }

    bachelormonGridEl.replaceChildren(...filtered.map((mon) => buildBachelormonAdminCard(mon)));
  }

  function renderBachelormonsAll() {
    renderBachelormonHeaderAndTabs();
    renderBachelormonGrid();
    lightbox.syncBachelormons(
      getModeratedBachelormons(),
      (mon) => bachelormonBlobUrls.resolve(mon),
      {
        includeHidden: true,
        getOpenOriginalHandler: (mon) => () => triggerBachelormonOpenOriginal(mon),
        getDownloadHandler: (mon) => () => triggerBachelormonDownload(mon),
      }
    );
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
      const nextTiles = await storage.getAll();
      if (!active) {
        return;
      }
      tilesById = nextTiles;
      renderAll();
    } catch (error) {
      if (active) {
        toaster.show(error?.message || 'Failed to load Derbomon admin state.', 'error');
      }
    }
  }

  async function refreshBachelormonsFromStorage() {
    try {
      const nextBachelormons = await storage.listBachelormons();
      if (!active) {
        return;
      }
      bachelormons = nextBachelormons;
      renderBachelormonsAll();
    } catch (error) {
      if (active) {
        toaster.show(error?.message || 'Failed to load Bachelormons.', 'error');
      }
    }
  }

  const unsubscribe = storage.subscribe(
    (nextTiles) => {
      if (!active) {
        return;
      }
      tilesById = nextTiles;
      renderAll();
    },
    (error) => {
      if (active) {
        toaster.show(error?.message || 'Lost connection to live board sync.', 'error');
      }
    }
  );

  const unsubscribeBachelormons = storage.subscribeBachelormons(
    (nextBachelormons) => {
      if (!active) {
        return;
      }
      bachelormons = nextBachelormons;
      renderBachelormonsAll();
    },
    (error) => {
      if (active) {
        toaster.show(error?.message || 'Lost connection to live Bachelormons sync.', 'error');
      }
    }
  );

  function stop() {
    if (!active) {
      return;
    }
    active = false;
    tabDerbomonsEl?.removeEventListener('click', onDerbomonsTabClick);
    tabBachelormonsEl?.removeEventListener('click', onBachelormonsTabClick);
    bachelormonBadgeEl?.removeEventListener('click', onBachelormonBadgeClick);
    window.removeEventListener('hashchange', onSectionHashChange);
    unsubscribe();
    unsubscribeBachelormons();
    blobUrls.dispose();
    bachelormonBlobUrls.dispose();
    lightbox.close();
    if (typeof storage.destroy === 'function') {
      storage.destroy();
    }
    summaryEl.replaceChildren();
    tabsEl.replaceChildren();
    gridEl.replaceChildren();
    if (bachelormonTabsEl) {
      bachelormonTabsEl.replaceChildren();
    }
    if (bachelormonGridEl) {
      bachelormonGridEl.replaceChildren();
    }
  }

  renderAll();
  renderBachelormonsAll();
  refreshFromStorage();
  refreshBachelormonsFromStorage();

  return { stop };
}

function initAdmin() {
  const gateEl = document.getElementById('admin-gate');
  const portalEl = document.getElementById('admin-portal');
  const gateCardEl = gateEl?.querySelector('.admin-gate__card') ?? null;
  const formEl = document.getElementById('admin-gate-form');
  const passcodeInput = document.getElementById('admin-passcode-input');
  const toggleBtn = document.getElementById('admin-passcode-toggle');
  const errorEl = document.getElementById('admin-gate-error');
  const submitBtn = document.getElementById('admin-gate-submit');
  const gateBoardLinkEl = document.getElementById('admin-gate-board-link');
  const lockBtn = document.getElementById('admin-lock-btn');

  const isLocalDriver = resolveStorageDriver() === 'indexeddb';
  if (gateBoardLinkEl && isLocalDriver) {
    gateBoardLinkEl.setAttribute('href', '../derbomon/?storage=local');
  }

  let sharedUi = null;
  let activeSession = null;
  let verifying = false;

  function ensureSharedUi() {
    if (!sharedUi) {
      sharedUi = {
        toaster: createToaster(),
        lightbox: createLightbox(),
        confirmDialog: createConfirmDialog(),
      };
    }
    return sharedUi;
  }

  // Fallback if gate elements are absent.
  if (!gateEl || !portalEl || !formEl || !passcodeInput) {
    activeSession = startAdminSession(ensureSharedUi());
    return;
  }

  function setPasscodeVisible(visible) {
    passcodeInput.type = visible ? 'text' : 'password';
    if (toggleBtn) {
      toggleBtn.textContent = visible ? 'Hide' : 'Show';
      toggleBtn.setAttribute('aria-pressed', String(visible));
      toggleBtn.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    }
  }

  function clearGateError() {
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
  }

  function showGateError(message) {
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    }
    if (gateCardEl) {
      gateCardEl.classList.remove('admin-gate__card--shake');
      void gateCardEl.offsetWidth;
      gateCardEl.classList.add('admin-gate__card--shake');
    }
  }

  function lockPortal({ focus = false } = {}) {
    if (activeSession) {
      activeSession.stop();
      activeSession = null;
    }
    portalEl.hidden = true;
    gateEl.hidden = false;
    passcodeInput.value = '';
    setPasscodeVisible(false);
    clearGateError();
    if (focus) {
      passcodeInput.focus();
    }
  }

  function unlockPortal() {
    gateEl.hidden = true;
    portalEl.hidden = false;
    passcodeInput.value = '';
    setPasscodeVisible(false);
    clearGateError();
    if (!activeSession) {
      activeSession = startAdminSession(ensureSharedUi());
    }
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const nextVisible = passcodeInput.type === 'password';
      setPasscodeVisible(nextVisible);
    });
  }

  passcodeInput.addEventListener('input', () => {
    clearGateError();
  });

  formEl.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (verifying) {
      return;
    }
    clearGateError();

    const candidate = passcodeInput.value;
    if (!candidate.trim()) {
      showGateError('Enter the Gym Leader password first!');
      passcodeInput.focus();
      return;
    }

    verifying = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Checking…';
    }

    try {
      const isValid = await verifyPasscode(candidate);
      if (!isValid) {
        showGateError('Nice try — wrong Gym Leader password!');
        passcodeInput.focus();
        passcodeInput.select();
        return;
      }

      rememberAdminUnlock();
      unlockPortal();
    } catch {
      showGateError('Could not verify password on this device. Please try again.');
    } finally {
      verifying = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Unlock Review Portal';
      }
    }
  });

  if (lockBtn) {
    lockBtn.addEventListener('click', () => {
      clearAdminUnlock();
      lockPortal({ focus: true });
    });
  }

  window.addEventListener('pagehide', () => {
    if (activeSession) {
      activeSession.stop();
      activeSession = null;
    }
  });

  if (isAdminUnlocked()) {
    unlockPortal();
  } else {
    lockPortal({ focus: true });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdmin);
} else {
  initAdmin();
}
