import {
  DERBOMONS,
  TILE_STATUS,
  computeProgress,
  createEmptyTile,
  tileHasPhoto,
} from './catalog.js';
import { scaleAndCompressImage, validateImageFile } from './image-scaler.js';
import {
  BACHELORMON_CAPTION_MAX_LENGTH,
  BACHELORMON_NAME_MAX_LENGTH,
  createStorageAdapter,
} from './storage.js';
import {
  BlobUrlManager,
  createBachelormonModal,
  createCameraIcon,
  createExpandIcon,
  createGreatBallIcon,
  createPokeballIcon,
  createTileBadgeCluster,
  createToaster,
  createLightbox,
  el,
  formatBytes,
  formatTimestamp,
  svgEl,
} from './ui.js';

function createFlameBadgeSvg() {
  return svgEl(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: 18,
      height: 18,
      'aria-hidden': 'true',
    },
    [
      svgEl('circle', { cx: 12, cy: 12, r: 11, fill: '#fb923c', stroke: '#1e2430', 'stroke-width': 1.8 }),
      svgEl('path', {
        d: 'M12.5 5.2c.8 2.6 3.1 3.7 3.1 6.7a3.9 3.9 0 0 1-7.8 0c0-1.9.9-3.3 2.1-4.3-.1 1.3.7 2.1 1.4 2.1.4-1.5.5-2.9 1.2-4.5Z',
        fill: '#991b1b',
      }),
    ]
  );
}

function initBoard() {
  const trackerEl = document.getElementById('pokedex-tracker');
  const percentEl = document.getElementById('pokedex-percent');
  const statsEl = document.getElementById('pokedex-stats');
  const barValidatedEl = document.getElementById('pokedex-bar-validated');
  const gridEl = document.getElementById('derbomon-grid');
  const bachelormonGridEl = document.getElementById('bachelormon-grid');
  const bachelormonCountEl = document.getElementById('bachelormon-count-pill');
  const addBachelormonBtn = document.getElementById('add-bachelormon-btn');
  const spotlightHostEl = document.getElementById('spotlight-host');
  const checkEls = [
    document.getElementById('assign-check-1'),
    document.getElementById('assign-check-2'),
    document.getElementById('assign-check-3'),
  ];
  const checkItems = [
    document.getElementById('assign-item-1'),
    document.getElementById('assign-item-2'),
    document.getElementById('assign-item-3'),
  ];

  if (!gridEl) {
    return;
  }

  const storage = createStorageAdapter();
  const blobUrls = new BlobUrlManager();
  const bachelormonBlobUrls = new BlobUrlManager();
  const toaster = createToaster();
  const lightbox = createLightbox();

  const fileInput = el('input', {
    type: 'file',
    accept: 'image/*',
    className: 'file-input-hidden',
    tabindex: '-1',
    'aria-label': 'Upload Derbomon photo',
  });
  document.body.appendChild(fileInput);

  let tilesById = {};
  let bachelormons = [];
  const uploadStates = new Map();
  let pendingUploadId = null;

  const addBachelormonModal = createBachelormonModal({
    validateFile: (file) => validateImageFile(file),
    maxNameLength: BACHELORMON_NAME_MAX_LENGTH,
    maxCaptionLength: BACHELORMON_CAPTION_MAX_LENGTH,
    onSubmit: async ({ file, name, caption, setProgress }) => {
      setProgress({
        percent: 5,
        label: 'Compressing…',
        detail: formatBytes(file.size),
      });

      const scaled = await scaleAndCompressImage(file);
      const totalApprox = formatBytes(scaled.compressedSize + scaled.originalSize);
      setProgress({
        percent: 8,
        label: 'Uploading 0%',
        detail: totalApprox ? `0 KB / ${totalApprox}` : '',
      });

      await storage.createBachelormon({
        name,
        caption,
        displayBlob: scaled.displayBlob,
        originalBlob: scaled.originalBlob,
        meta: {
          mimeType: scaled.mimeType,
          originalMimeType: scaled.originalMimeType,
          originalFileName: scaled.originalFileName,
          width: scaled.width,
          height: scaled.height,
          originalWidth: scaled.originalWidth,
          originalHeight: scaled.originalHeight,
          originalSize: scaled.originalSize,
          compressedSize: scaled.compressedSize,
        },
        onProgress: ({ phase, percent, bytesTransferred, totalBytes }) => {
          if (phase === 'saving') {
            setProgress({
              percent: 99,
              label: 'Saving…',
              detail: 'Syncing Bachelormons',
            });
            return;
          }
          if (phase === 'done') {
            setProgress({
              percent: 100,
              label: 'Done!',
              detail: '',
            });
            return;
          }
          const transferredText = formatBytes(bytesTransferred) || '0 KB';
          const totalText = formatBytes(totalBytes);
          setProgress({
            percent,
            label: `Uploading ${percent}%`,
            detail: totalText ? `${transferredText} / ${totalText}` : '',
          });
        },
      });

      const webSizeText = formatBytes(scaled.compressedSize);
      const origSizeText = formatBytes(scaled.originalSize);
      const sizeSummary = origSizeText
        ? `${webSizeText} web + ${origSizeText} original`
        : `${webSizeText} web + full original`;
      toaster.show(`${name} added to Bachelormons (${sizeSummary})!`, 'success');
    },
  });

  if (addBachelormonBtn) {
    addBachelormonBtn.addEventListener('click', () => addBachelormonModal.open());
  }

  function setUploadState(tileId, nextState, { rerender = false } = {}) {
    uploadStates.set(tileId, nextState);
    if (rerender) {
      renderGrid();
      return;
    }

    // Update overlay DOM in place so progress ticks never rebuild the 15-card grid.
    const card = gridEl.querySelector(`[data-derbomon-id="${tileId}"]`);
    const overlay = card?.querySelector('.upload-overlay');
    if (!overlay) {
      renderGrid();
      return;
    }

    const labelEl = overlay.querySelector('.upload-overlay__label');
    const detailEl = overlay.querySelector('.upload-overlay__detail');
    const barEl = overlay.querySelector('.upload-progress__bar');
    const trackEl = overlay.querySelector('.upload-progress');

    if (labelEl) {
      labelEl.textContent = nextState.label;
    }
    if (detailEl) {
      detailEl.textContent = nextState.detail || '';
      detailEl.hidden = !nextState.detail;
    }
    if (barEl) {
      barEl.style.width = `${Math.max(0, Math.min(100, nextState.percent ?? 0))}%`;
    }
    if (trackEl) {
      trackEl.setAttribute('aria-valuenow', String(Math.round(nextState.percent ?? 0)));
    }
  }

  function openPickerFor(tileId) {
    const current = tilesById[tileId] ?? createEmptyTile(tileId);
    if (current.locked) {
      toaster.show('This Derbomon is locked and cannot be overridden.', 'error');
      return;
    }
    if (uploadStates.has(tileId)) {
      return;
    }
    pendingUploadId = tileId;
    fileInput.value = '';
    fileInput.click();
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    const targetId = pendingUploadId;
    pendingUploadId = null;
    fileInput.value = '';

    if (!file || !targetId) {
      return;
    }

    const targetMeta = DERBOMONS.find((entry) => entry.id === targetId);
    const current = tilesById[targetId] ?? createEmptyTile(targetId);
    if (current.locked) {
      toaster.show(`${targetMeta?.name ?? 'This Derbomon'} is locked and cannot be overridden.`, 'error');
      return;
    }

    setUploadState(
      targetId,
      {
        stage: 'compressing',
        percent: 5,
        label: 'Compressing…',
        detail: formatBytes(file.size),
      },
      { rerender: true }
    );

    try {
      const scaled = await scaleAndCompressImage(file);
      setUploadState(targetId, {
        stage: 'uploading',
        percent: 8,
        label: 'Uploading 0%',
        detail: `0 / ${formatBytes(scaled.compressedSize + scaled.originalSize)}`,
      });

      await storage.uploadPhoto(targetId, {
        displayBlob: scaled.displayBlob,
        originalBlob: scaled.originalBlob,
        meta: {
          mimeType: scaled.mimeType,
          originalMimeType: scaled.originalMimeType,
          originalFileName: scaled.originalFileName,
          width: scaled.width,
          height: scaled.height,
          originalWidth: scaled.originalWidth,
          originalHeight: scaled.originalHeight,
          originalSize: scaled.originalSize,
          compressedSize: scaled.compressedSize,
        },
        onProgress: ({ phase, percent, bytesTransferred, totalBytes }) => {
          if (phase === 'saving') {
            setUploadState(targetId, {
              stage: 'saving',
              percent: 99,
              label: 'Saving…',
              detail: 'Syncing board',
            });
            return;
          }
          if (phase === 'done') {
            setUploadState(targetId, {
              stage: 'done',
              percent: 100,
              label: 'Done!',
              detail: '',
            });
            return;
          }
          const transferredText = formatBytes(bytesTransferred) || '0 KB';
          const totalText = formatBytes(totalBytes);
          setUploadState(targetId, {
            stage: 'uploading',
            percent,
            label: `Uploading ${percent}%`,
            detail: totalText ? `${transferredText} / ${totalText}` : '',
          });
        },
      });

      const webSizeText = formatBytes(scaled.compressedSize);
      const origSizeText = formatBytes(scaled.originalSize);
      const sizeSummary = origSizeText
        ? `${webSizeText} web + ${origSizeText} original`
        : `${webSizeText} web + full original`;
      toaster.show(
        `${targetMeta?.name ?? 'Derbomon'} photo saved (${sizeSummary}) — pending review.`,
        'success'
      );
    } catch (error) {
      toaster.show(error?.message || 'Could not process that photo. Please try another.', 'error');
      await refreshFromStorage();
    } finally {
      uploadStates.delete(targetId);
      renderGrid();
    }
  });

  function renderTracker(progress) {
    if (!trackerEl || !percentEl || !statsEl || !barValidatedEl) {
      return;
    }

    const isComplete = progress.validated === progress.total;
    trackerEl.classList.toggle('pokedex-tracker--complete', isComplete);

    percentEl.textContent = isComplete
      ? `100% caught (${progress.validated}/${progress.total} validated) — Set Complete!`
      : `${progress.percent}% caught (${progress.validated}/${progress.total} validated)`;

    const parts = [`${progress.pending} pending`];
    if (progress.invalidated > 0) {
      parts.push(`${progress.invalidated} needs retry`);
    }
    statsEl.textContent = parts.join(' • ');

    barValidatedEl.style.width = `${progress.percent}%`;

    const milestoneStates = [
      progress.uploaded === progress.total,
      progress.uploaded === progress.total && progress.invalidated === 0,
      progress.validated === progress.total,
    ];

    milestoneStates.forEach((done, idx) => {
      const checkNode = checkEls[idx];
      const itemNode = checkItems[idx];
      if (checkNode) {
        checkNode.textContent = done ? '✓' : '';
      }
      if (itemNode) {
        itemNode.classList.toggle('assignment-item--done', done);
      }
    });
  }

  function renderSpotlight() {
    if (!spotlightHostEl) {
      return;
    }

    const candidates = DERBOMONS.map((derbomon) => ({
      derbomon,
      tile: tilesById[derbomon.id] ?? createEmptyTile(derbomon.id),
    })).filter(({ tile }) => tileHasPhoto(tile));

    candidates.sort((a, b) => {
      const aVal = a.tile.status === TILE_STATUS.VALIDATED ? 1 : 0;
      const bVal = b.tile.status === TILE_STATUS.VALIDATED ? 1 : 0;
      if (aVal !== bVal) {
        return bVal - aVal;
      }
      return (b.tile.updatedAt || '').localeCompare(a.tile.updatedAt || '');
    });

    const featured = candidates[0];
    if (!featured) {
      const staticCard = el(
        'div',
        { className: 'spotlight-card spotlight-card--static', 'aria-label': 'Example Derbomon card' },
        [
          el('div', { className: 'spotlight-card__inner' }, [
            el('div', { className: 'spotlight-card__header' }, [
              el('span', { className: 'spotlight-card__name', text: 'Derbizard' }),
              el('span', { className: 'spotlight-card__hp' }, [
                el('span', { text: 'HP ' }),
                el('span', { className: 'spotlight-card__hp-num', text: '150' }),
                createFlameBadgeSvg(),
              ]),
            ]),
            el('div', { className: 'spotlight-card__frame' }, [
              el('div', { className: 'spotlight-placeholder' }, [
                createPokeballIcon('pokeball-icon'),
                el('span', {
                  className: 'spotlight-placeholder__tag',
                  text: 'Snap 15 Derbomons in Krakau!',
                }),
              ]),
            ]),
          ]),
        ]
      );
      spotlightHostEl.replaceChildren(staticCard);
      return;
    }

    const { derbomon, tile } = featured;
    const imageUrl = blobUrls.resolve(tile);
    const cardBtn = el(
      'button',
      {
        type: 'button',
        className: 'spotlight-card',
        'aria-label': `Preview featured ${derbomon.name} photo`,
        onClick: () => {
          if (imageUrl) {
            lightbox.open({
              derbomon,
              tile,
              imageUrl,
              onReplace: tile.locked ? null : () => openPickerFor(derbomon.id),
            });
          }
        },
      },
      [
        el('div', { className: 'spotlight-card__inner' }, [
          el('div', { className: 'spotlight-card__header' }, [
            el('span', { className: 'spotlight-card__name', text: derbomon.name }),
            el('span', { className: 'spotlight-card__hp' }, [
              el('span', { text: 'HP ' }),
              el('span', { className: 'spotlight-card__hp-num', text: '150' }),
              createFlameBadgeSvg(),
            ]),
          ]),
          el('div', { className: 'spotlight-card__frame' }, [
            imageUrl
              ? el('img', {
                  src: imageUrl,
                  alt: `${derbomon.name} — ${derbomon.caption}`,
                })
              : null,
          ]),
        ]),
      ]
    );
    spotlightHostEl.replaceChildren(cardBtn);
  }

  function buildCard(derbomon) {
    const tile = tilesById[derbomon.id] ?? createEmptyTile(derbomon.id);
    const imageUrl = blobUrls.resolve(tile);
    const hasPhoto = Boolean(imageUrl);
    const uploadState = uploadStates.get(derbomon.id) ?? null;
    const isUploading = Boolean(uploadState);
    const isLocked = Boolean(tile.locked);

    const cardClasses = ['derbo-card'];
    if (hasPhoto && tile.status === TILE_STATUS.VALIDATED) {
      cardClasses.push('derbo-card--validated');
    }

    const mediaChildren = [];

    if (hasPhoto) {
      mediaChildren.push(
        el(
          'button',
          {
            type: 'button',
            className: 'photo-slot-btn photo-slot-btn--filled',
            'aria-label': `View ${derbomon.name} photo`,
            onClick: () =>
              lightbox.open({
                derbomon,
                tile,
                imageUrl,
                onReplace: isLocked ? null : () => openPickerFor(derbomon.id),
              }),
          },
          [
            el('img', {
              className: 'photo-slot-img',
              src: imageUrl,
              alt: `${derbomon.name} — ${derbomon.caption}`,
              loading: 'lazy',
            }),
            el('span', { className: 'expand-pill', 'aria-hidden': 'true' }, [
              createExpandIcon(),
            ]),
          ]
        )
      );
    } else {
      mediaChildren.push(
        el(
          'button',
          {
            type: 'button',
            className: 'photo-slot-btn photo-slot-btn--empty',
            disabled: isLocked || isUploading,
            'aria-label': isLocked
              ? `${derbomon.name} is locked`
              : `Upload photo for ${derbomon.name}`,
            onClick: () => openPickerFor(derbomon.id),
          },
          [
            createCameraIcon(),
            el('span', {
              className: 'photo-slot__hint',
              text: isLocked ? 'Locked' : 'Tap to upload',
            }),
          ]
        )
      );
    }

    const badgeCluster = createTileBadgeCluster(tile);
    if (badgeCluster.childElementCount > 0) {
      badgeCluster.classList.add('tile-badges--overlay');
      mediaChildren.push(badgeCluster);
    }

    if (isUploading && uploadState) {
      const pct = Math.max(0, Math.min(100, Math.round(uploadState.percent ?? 0)));
      const progressBar = el('div', { className: 'upload-progress__bar' });
      progressBar.style.width = `${pct}%`;

      mediaChildren.push(
        el('div', { className: 'upload-overlay', role: 'status' }, [
          el('span', { className: 'spinner', 'aria-hidden': 'true' }),
          el('span', { className: 'upload-overlay__label', text: uploadState.label }),
          el(
            'div',
            {
              className: 'upload-progress',
              role: 'progressbar',
              'aria-label': `Uploading ${derbomon.name}`,
              'aria-valuemin': '0',
              'aria-valuemax': '100',
              'aria-valuenow': String(pct),
            },
            [progressBar]
          ),
          el('span', {
            className: 'upload-overlay__detail',
            text: uploadState.detail || '',
            hidden: !uploadState.detail,
          }),
        ])
      );
    }

    let actionFooter = null;
    if (hasPhoto) {
      if (isLocked) {
        actionFooter = el('div', { className: 'derbo-card__actions' }, [
          el('span', { className: 'card-locked-note', text: '🔒 Locked' }),
        ]);
      } else {
        const isInvalidated = tile.status === TILE_STATUS.INVALIDATED;
        actionFooter = el('div', { className: 'derbo-card__actions' }, [
          el('button', {
            type: 'button',
            className: isInvalidated
              ? 'card-action-btn card-action-btn--retry'
              : 'card-action-btn',
            disabled: isUploading,
            text: isInvalidated ? 'Retry photo' : 'Replace photo',
            onClick: () => openPickerFor(derbomon.id),
          }),
        ]);
      }
    }

    return el(
      'article',
      {
        className: cardClasses.join(' '),
        dataset: { derbomonId: derbomon.id, status: tile.status },
      },
      [
        el('div', { className: 'derbo-card__inner' }, [
          el('div', { className: 'derbo-card__header' }, [
            el('div', { className: 'derbo-card__title-group' }, [
              createPokeballIcon(),
              el('h3', { className: 'derbo-card__name', text: derbomon.name }),
            ]),
          ]),
          el('div', { className: 'derbo-card__media' }, mediaChildren),
          el('p', { className: 'derbo-card__caption', text: derbomon.caption }),
          actionFooter,
        ]),
      ]
    );
  }

  function buildBachelormonCard(mon) {
    const imageUrl = bachelormonBlobUrls.resolve(mon);
    const timeText = formatTimestamp(mon.createdAt);

    const mediaChildren = [
      imageUrl
        ? el(
            'button',
            {
              type: 'button',
              className: 'photo-slot-btn photo-slot-btn--filled',
              'aria-label': `View ${mon.name} photo`,
              onClick: () =>
                lightbox.open({
                  kind: 'bachelormon',
                  bachelormon: mon,
                  imageUrl,
                }),
            },
            [
              el('img', {
                className: 'photo-slot-img',
                src: imageUrl,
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

    return el(
      'article',
      {
        className: 'derbo-card bachelormon-card',
        dataset: { bachelormonId: mon.id },
      },
      [
        el('div', { className: 'derbo-card__inner bachelormon-card__inner' }, [
          el('div', { className: 'derbo-card__header' }, [
            el('div', { className: 'derbo-card__title-group' }, [
              createGreatBallIcon(),
              el('h3', { className: 'derbo-card__name', text: mon.name }),
            ]),
            el('span', { className: 'bachelormon-card__badge', text: 'Wild' }),
          ]),
          el('div', { className: 'derbo-card__media' }, mediaChildren),
          mon.caption
            ? el('p', { className: 'derbo-card__caption', text: mon.caption })
            : null,
          timeText
            ? el('p', { className: 'bachelormon-card__time', text: timeText })
            : null,
        ]),
      ]
    );
  }

  function renderGrid() {
    const cards = DERBOMONS.map((derbomon) => buildCard(derbomon));
    gridEl.replaceChildren(...cards);
  }

  function renderBachelormons() {
    const visible = bachelormons.filter((mon) => mon && mon.hidden !== true);

    if (bachelormonCountEl) {
      bachelormonCountEl.textContent =
        visible.length === 1 ? '1 wild pic' : `${visible.length} wild pics`;
    }

    bachelormonBlobUrls.prune(visible.map((mon) => mon.id));

    if (bachelormonGridEl) {
      if (visible.length === 0) {
        bachelormonGridEl.replaceChildren(
          el('div', { className: 'bachelormon-empty-state' }, [
            el('p', {
              className: 'bachelormon-empty-state__title',
              text: 'No wild Bachelormons spotted yet!',
            }),
            el('p', {
              className: 'bachelormon-empty-state__desc',
              text: 'Caught a hilarious moment or custom meme during the weekend? Add the first one below.',
            }),
            el('button', {
              type: 'button',
              className: 'btn btn--bachelormon',
              text: '+ Add a Bachelormon',
              onClick: () => addBachelormonModal.open(),
            }),
          ])
        );
      } else {
        bachelormonGridEl.replaceChildren(...visible.map((mon) => buildBachelormonCard(mon)));
      }
    }

    lightbox.syncBachelormons(bachelormons, (mon) => bachelormonBlobUrls.resolve(mon), {
      includeHidden: false,
    });
  }

  function renderAll() {
    const progress = computeProgress(tilesById);
    renderTracker(progress);
    renderSpotlight();
    renderGrid();
    lightbox.sync(tilesById, (tile) => blobUrls.resolve(tile), {
      getReplaceHandler: (derbomon, tile) =>
        tile.locked ? null : () => openPickerFor(derbomon.id),
    });
  }

  async function refreshFromStorage() {
    try {
      tilesById = await storage.getAll();
      renderAll();
    } catch (error) {
      toaster.show(error?.message || 'Failed to load Derbomon board.', 'error');
    }
  }

  async function refreshBachelormonsFromStorage() {
    try {
      bachelormons = await storage.listBachelormons();
      renderBachelormons();
    } catch (error) {
      toaster.show(error?.message || 'Failed to load Bachelormons.', 'error');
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

  const unsubscribeBachelormons = storage.subscribeBachelormons(
    (nextBachelormons) => {
      bachelormons = nextBachelormons;
      renderBachelormons();
    },
    (error) => {
      toaster.show(error?.message || 'Lost connection to live Bachelormons sync.', 'error');
    }
  );

  window.addEventListener('pagehide', () => {
    unsubscribe();
    unsubscribeBachelormons();
    addBachelormonModal.dispose();
    blobUrls.dispose();
    bachelormonBlobUrls.dispose();
    if (typeof storage.destroy === 'function') {
      storage.destroy();
    }
  });

  renderAll();
  renderBachelormons();
  refreshFromStorage();
  refreshBachelormonsFromStorage();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initBoard);
} else {
  initBoard();
}
