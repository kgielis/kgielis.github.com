import { TILE_STATUS, tileHasPhoto } from './catalog.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Safe DOM element builder (never uses innerHTML).
 * @param {string} tag
 * @param {Record<string, unknown>} [props]
 * @param {Array<Node | string | null | undefined | false>} [children]
 */
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);

  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    if (key === 'className') {
      node.className = String(value);
    } else if (key === 'text') {
      node.textContent = String(value);
    } else if (key === 'dataset' && typeof value === 'object') {
      for (const [dataKey, dataVal] of Object.entries(value)) {
        if (dataVal !== undefined && dataVal !== null) {
          node.dataset[dataKey] = String(dataVal);
        }
      }
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'disabled' || key === 'hidden' || key === 'checked') {
      node[key] = Boolean(value);
    } else if (value === true) {
      node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(value));
    }
  }

  for (const child of children) {
    if (child === null || child === undefined || child === false) {
      continue;
    }
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }

  return node;
}

/**
 * Safe SVG element builder.
 * @param {string} tag
 * @param {Record<string, string | number>} [attrs]
 * @param {Array<SVGElement>} [children]
 */
export function svgEl(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, String(value));
  }
  for (const child of children) {
    if (child) {
      node.appendChild(child);
    }
  }
  return node;
}

export function createPokeballIcon(className = 'pokeball-icon') {
  return svgEl(
    'svg',
    {
      viewBox: '0 0 32 32',
      class: className,
      'aria-hidden': 'true',
    },
    [
      svgEl('circle', { cx: 16, cy: 16, r: 14, fill: '#ffffff', stroke: '#1e293b', 'stroke-width': 2.5 }),
      svgEl('path', {
        d: 'M2.5 16 A13.5 13.5 0 0 1 29.5 16 Z',
        fill: '#ef4444',
        stroke: '#1e293b',
        'stroke-width': 2.5,
      }),
      svgEl('line', { x1: 2, y1: 16, x2: 30, y2: 16, stroke: '#1e293b', 'stroke-width': 2.5 }),
      svgEl('circle', { cx: 16, cy: 16, r: 4.5, fill: '#ffffff', stroke: '#1e293b', 'stroke-width': 2.5 }),
      svgEl('circle', { cx: 16, cy: 16, r: 1.8, fill: '#e2e8f0' }),
    ]
  );
}

export function createGreatBallIcon(className = 'pokeball-icon') {
  return svgEl(
    'svg',
    {
      viewBox: '0 0 32 32',
      class: className,
      'aria-hidden': 'true',
    },
    [
      svgEl('circle', { cx: 16, cy: 16, r: 14, fill: '#ffffff', stroke: '#1e293b', 'stroke-width': 2.5 }),
      svgEl('path', {
        d: 'M2.5 16 A13.5 13.5 0 0 1 29.5 16 Z',
        fill: '#0ea5e9',
        stroke: '#1e293b',
        'stroke-width': 2.5,
      }),
      svgEl('path', {
        d: 'M7 6.5 L12.2 12 L9.4 13.8 L5 8.8 Z',
        fill: '#ec4899',
      }),
      svgEl('path', {
        d: 'M25 6.5 L19.8 12 L22.6 13.8 L27 8.8 Z',
        fill: '#ec4899',
      }),
      svgEl('line', { x1: 2, y1: 16, x2: 30, y2: 16, stroke: '#1e293b', 'stroke-width': 2.5 }),
      svgEl('circle', { cx: 16, cy: 16, r: 4.5, fill: '#ffffff', stroke: '#1e293b', 'stroke-width': 2.5 }),
      svgEl('circle', { cx: 16, cy: 16, r: 1.8, fill: '#bae6fd' }),
    ]
  );
}

export function createCameraIcon(className = 'camera-icon') {
  return svgEl(
    'svg',
    {
      viewBox: '0 0 48 40',
      class: className,
      fill: 'none',
      'aria-hidden': 'true',
    },
    [
      svgEl('path', {
        d: 'M15 8L18 4H30L33 8H40C42.2 8 44 9.8 44 12V32C44 34.2 42.2 36 40 36H8C5.8 36 4 34.2 4 32V12C4 9.8 5.8 8 8 8H15Z',
        stroke: 'currentColor',
        'stroke-width': 2.8,
        'stroke-linejoin': 'round',
      }),
      svgEl('circle', {
        cx: 24,
        cy: 22,
        r: 7.5,
        stroke: 'currentColor',
        'stroke-width': 2.8,
      }),
      svgEl('circle', { cx: 36.5, cy: 14.5, r: 1.8, fill: 'currentColor' }),
    ]
  );
}

export function createLockIcon(className = 'lock-svg') {
  return svgEl(
    'svg',
    {
      viewBox: '0 0 20 20',
      class: className,
      fill: 'none',
      'aria-hidden': 'true',
    },
    [
      svgEl('rect', {
        x: 4,
        y: 9,
        width: 12,
        height: 9,
        rx: 2,
        fill: 'currentColor',
        opacity: 0.22,
        stroke: 'currentColor',
        'stroke-width': 1.8,
      }),
      svgEl('path', {
        d: 'M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9',
        stroke: 'currentColor',
        'stroke-width': 1.8,
        'stroke-linecap': 'round',
      }),
      svgEl('circle', { cx: 10, cy: 13.5, r: 1.2, fill: 'currentColor' }),
    ]
  );
}

export function createExpandIcon(className = 'expand-svg') {
  return svgEl(
    'svg',
    {
      viewBox: '0 0 20 20',
      class: className,
      fill: 'none',
      'aria-hidden': 'true',
    },
    [
      svgEl('path', {
        d: 'M12.5 3.5H16.5V7.5M16.5 3.5L11.5 8.5M7.5 16.5H3.5V12.5M3.5 16.5L8.5 11.5',
        stroke: 'currentColor',
        'stroke-width': 2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    ]
  );
}

const STATUS_BADGE_META = {
  [TILE_STATUS.PENDING]: {
    symbol: '?',
    label: 'Unvalidated (pending review)',
    className: 'status-badge status-badge--pending',
  },
  [TILE_STATUS.INVALIDATED]: {
    symbol: '✕',
    label: 'Invalidated — replace photo',
    className: 'status-badge status-badge--invalidated',
  },
  [TILE_STATUS.VALIDATED]: {
    symbol: '✓',
    label: 'Validated',
    className: 'status-badge status-badge--validated',
  },
};

/**
 * Render consistent status + lock badges for a tile.
 * Empty tiles show no status badge (only lock badge if explicitly locked).
 * @param {{ status: string, locked: boolean, photoBlob?: Blob | null, photoUrl?: string | null }} tile
 */
export function createTileBadgeCluster(tile) {
  const cluster = el('div', { className: 'tile-badges' });
  const hasPhoto = tileHasPhoto(tile);

  if (hasPhoto && STATUS_BADGE_META[tile.status]) {
    const meta = STATUS_BADGE_META[tile.status];
    cluster.append(
      el('span', {
        className: meta.className,
        title: meta.label,
        'aria-label': meta.label,
        text: meta.symbol,
      })
    );
  }

  if (tile.locked) {
    cluster.append(
      el(
        'span',
        {
          className: 'status-badge status-badge--locked',
          title: 'Locked — protected from overrides',
          'aria-label': 'Locked',
        },
        [createLockIcon('lock-badge-icon')]
      )
    );
  }

  return cluster;
}

export function getStatusDisplayText(tile) {
  const hasPhoto = tileHasPhoto(tile);
  if (!hasPhoto || tile.status === TILE_STATUS.EMPTY) {
    return tile.locked ? 'Empty • Locked' : 'Empty';
  }
  const map = {
    [TILE_STATUS.PENDING]: 'Pending review (?)',
    [TILE_STATUS.VALIDATED]: 'Validated (✓)',
    [TILE_STATUS.INVALIDATED]: 'Invalidated (✕)',
  };
  const label = map[tile.status] ?? 'Pending review (?)';
  return tile.locked ? `${label} • Locked` : label;
}

/**
 * Manages object URLs for IndexedDB Blobs so unchanged photos keep stable URLs
 * without flicker and replaced/removed blobs revoke old URLs cleanly.
 */
export class BlobUrlManager {
  constructor() {
    this.cache = new Map();
  }

  /**
   * Resolve fast web-optimized display URL for a tile.
   * @param {{ id: string, displayUrl?: string | null, displayBlob?: Blob | null, updatedAt?: string | null }} tile
   * @returns {string | null}
   */
  resolve(tile) {
    if (tile.displayUrl) {
      this._revoke(tile.id);
      return tile.displayUrl;
    }

    if (!(tile.displayBlob instanceof Blob)) {
      this._revoke(tile.id);
      return null;
    }

    const versionKey = tile.photoMeta?.uploadedAt ?? tile.updatedAt ?? tile.createdAt ?? null;
    const existing = this.cache.get(tile.id);
    if (
      existing &&
      existing.versionKey === versionKey &&
      existing.size === tile.displayBlob.size &&
      existing.type === tile.displayBlob.type
    ) {
      return existing.url;
    }

    this._revoke(tile.id);
    const url = URL.createObjectURL(tile.displayBlob);
    this.cache.set(tile.id, {
      url,
      versionKey,
      size: tile.displayBlob.size,
      type: tile.displayBlob.type,
    });
    return url;
  }

  prune(activeIds) {
    const keep = activeIds instanceof Set ? activeIds : new Set(activeIds);
    for (const id of [...this.cache.keys()]) {
      if (!keep.has(id)) {
        this._revoke(id);
      }
    }
  }

  _revoke(id) {
    const existing = this.cache.get(id);
    if (existing) {
      URL.revokeObjectURL(existing.url);
      this.cache.delete(id);
    }
  }

  dispose() {
    for (const entry of this.cache.values()) {
      URL.revokeObjectURL(entry.url);
    }
    this.cache.clear();
  }
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatShortTime(iso) {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatTimestamp(iso) {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const timeText = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (sameDay) {
    return timeText;
  }
  const dateText = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dateText}, ${timeText}`;
}

const MIME_EXTENSION_MAP = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/avif': 'avif',
};

function inferDownloadFilename(derbomon, tile) {
  const safePrefix = String(derbomon?.downloadPrefix || derbomon?.id || 'photo')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48) || 'photo';
  const originalName = tile.photoMeta?.originalFileName;
  if (typeof originalName === 'string' && originalName.trim()) {
    const clean = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
    return `${safePrefix}-original-${clean}`;
  }

  const mime = (
    tile.photoMeta?.originalMimeType ||
    tile.originalBlob?.type ||
    tile.displayBlob?.type ||
    'image/jpeg'
  ).toLowerCase();
  const ext = MIME_EXTENSION_MAP[mime] || 'jpg';
  return `${safePrefix}-original.${ext}`;
}

function triggerBlobDownload(blob, filename) {
  const objectUrl = URL.createObjectURL(blob);
  const link = el('a', {
    href: objectUrl,
    download: filename,
    className: 'sr-only',
  });
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
}

/**
 * Trigger a clean download of the untouched original image (or display image fallback).
 * Fetches remote Firebase Cloud Storage URLs as a Blob when CORS permits so browsers
 * honor the suggested filename cleanly; falls back to direct download link otherwise
 * (originals are also uploaded with Content-Disposition: attachment).
 *
 * @param {{ id: string, name: string }} derbomon
 * @param {ReturnType<import('./catalog.js').createEmptyTile>} tile
 * @returns {Promise<boolean>}
 */
export async function downloadOriginalPhoto(derbomon, tile) {
  const filename = inferDownloadFilename(derbomon, tile);
  const blob = tile.originalBlob instanceof Blob ? tile.originalBlob : tile.displayBlob;

  if (blob instanceof Blob) {
    triggerBlobDownload(blob, filename);
    return true;
  }

  const remoteUrl = tile.originalUrl || tile.displayUrl;
  if (!remoteUrl) {
    return false;
  }

  try {
    const response = await fetch(remoteUrl, { mode: 'cors' });
    if (response.ok) {
      const fetchedBlob = await response.blob();
      if (fetchedBlob.size > 0) {
        triggerBlobDownload(fetchedBlob, filename);
        return true;
      }
    }
  } catch {
    // Fallback below handles buckets without CORS headers yet; Firebase objects carry
    // Content-Disposition: attachment so direct navigation still downloads cleanly.
  }

  const link = el('a', {
    href: remoteUrl,
    download: filename,
    target: '_blank',
    rel: 'noopener noreferrer',
    className: 'sr-only',
  });
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}

/**
 * Open the untouched full-resolution original image in a new tab (remote URL or local Blob).
 * @param {{ originalUrl?: string | null, displayUrl?: string | null, originalBlob?: Blob | null, displayBlob?: Blob | null }} record
 * @returns {boolean}
 */
export function openOriginalPhoto(record) {
  const remoteUrl = record?.originalUrl || record?.displayUrl;
  if (remoteUrl) {
    window.open(remoteUrl, '_blank', 'noopener,noreferrer');
    return true;
  }

  const blob = record?.originalBlob instanceof Blob ? record.originalBlob : record?.displayBlob;
  if (blob instanceof Blob) {
    const objectUrl = URL.createObjectURL(blob);
    window.open(objectUrl, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    return true;
  }

  return false;
}

/**
 * Lightweight accessible toast notifications.
 */
export function createToaster() {
  const container = el('div', {
    className: 'toast-stack',
    role: 'region',
    'aria-label': 'Notifications',
  });
  document.body.appendChild(container);

  function show(message, variant = 'info', durationMs = 4200) {
    const toast = el(
      'div',
      {
        className: `toast toast--${variant}`,
        role: variant === 'error' ? 'alert' : 'status',
      },
      [
        el('span', { className: 'toast__text', text: message }),
        el('button', {
          type: 'button',
          className: 'toast__close',
          'aria-label': 'Dismiss notification',
          text: '×',
          onClick: () => toast.remove(),
        }),
      ]
    );
    container.appendChild(toast);

    if (durationMs > 0) {
      window.setTimeout(() => {
        if (toast.isConnected) {
          toast.remove();
        }
      }, durationMs);
    }
  }

  return { show };
}

/**
 * Accessible shared Lightbox modal for full-size photo inspection (Derbomons & Bachelormons).
 * @param {{ showActions?: boolean }} [options]
 */
export function createLightbox({ showActions = true } = {}) {
  let previousFocus = null;
  let activeKind = null;
  let activeDerbomon = null;
  let activeBachelormonId = null;
  let activeReplaceHandler = null;
  let activeDownloadHandler = null;
  let activeOpenOriginalHandler = null;

  const imgEl = el('img', { className: 'lightbox__img', alt: '' });
  const iconHostEl = el('span', { className: 'lightbox__icon-host' }, [
    createPokeballIcon('pokeball-icon'),
  ]);
  const titleEl = el('h2', { className: 'lightbox__title', id: 'derbomon-lightbox-title' });
  const captionEl = el('p', { className: 'lightbox__caption' });
  const metaEl = el('p', { className: 'lightbox__meta' });
  const badgesEl = el('div', { className: 'lightbox__badges' });
  const openOriginalBtn = showActions
    ? el('button', {
        type: 'button',
        className: 'btn btn--ghost lightbox__open-original',
        text: '↗ Open original',
        hidden: true,
        onClick: () => {
          if (activeOpenOriginalHandler) {
            activeOpenOriginalHandler();
          }
        },
      })
    : null;
  const downloadBtn = showActions
    ? el('button', {
        type: 'button',
        className: 'btn btn--ghost lightbox__download',
        text: '⬇ Download original',
        hidden: true,
        onClick: () => {
          if (activeDownloadHandler) {
            activeDownloadHandler();
          }
        },
      })
    : null;
  const replaceBtn = showActions
    ? el('button', {
        type: 'button',
        className: 'btn btn--primary lightbox__replace',
        text: 'Replace photo',
        hidden: true,
        onClick: () => {
          const handler = activeReplaceHandler;
          close();
          if (handler) {
            handler();
          }
        },
      })
    : null;
  const actionsEl = showActions
    ? el('div', { className: 'lightbox__actions', hidden: true }, [
        openOriginalBtn,
        downloadBtn,
        replaceBtn,
      ])
    : null;
  const detailsEl = el('div', { className: 'lightbox__details' }, [captionEl, metaEl]);
  const footerEl = el('div', { className: 'lightbox__footer' }, [detailsEl, actionsEl]);
  const closeBtn = el('button', {
    type: 'button',
    className: 'lightbox__close',
    'aria-label': 'Close photo preview',
    text: '×',
    onClick: () => close(),
  });

  const lightboxCardEl = el('div', { className: 'lightbox-card' }, [
    el('div', { className: 'lightbox__header' }, [
      el('div', { className: 'lightbox__heading' }, [iconHostEl, titleEl]),
      badgesEl,
      closeBtn,
    ]),
    el('div', { className: 'lightbox__stage' }, [imgEl]),
    footerEl,
  ]);

  const dialog = el(
    'div',
    {
      className: 'modal-backdrop',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'derbomon-lightbox-title',
      hidden: true,
      onClick: (event) => {
        if (event.target === dialog) {
          close();
        }
      },
    },
    [lightboxCardEl]
  );

  document.body.appendChild(dialog);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !dialog.hidden) {
      close();
    }
  });

  function updateFooterVisibility({ showOpenOriginal, showDownload, showReplace }) {
    if (actionsEl && openOriginalBtn && downloadBtn && replaceBtn) {
      openOriginalBtn.hidden = !showOpenOriginal;
      downloadBtn.hidden = !showDownload;
      replaceBtn.hidden = !showReplace;
      actionsEl.hidden = openOriginalBtn.hidden && downloadBtn.hidden && replaceBtn.hidden;
    }
    detailsEl.hidden = captionEl.hidden && metaEl.hidden;
    footerEl.hidden = detailsEl.hidden && (!actionsEl || actionsEl.hidden);
  }

  function applyDerbomonContent({
    derbomon,
    tile,
    imageUrl,
    onReplace,
    onDownloadOriginal,
    onOpenOriginal,
  }) {
    activeKind = 'derbomon';
    activeDerbomon = derbomon;
    activeBachelormonId = null;
    activeReplaceHandler = showActions && typeof onReplace === 'function' ? onReplace : null;
    activeDownloadHandler =
      showActions && typeof onDownloadOriginal === 'function' ? onDownloadOriginal : null;
    activeOpenOriginalHandler =
      showActions && typeof onOpenOriginal === 'function' ? onOpenOriginal : null;

    lightboxCardEl.classList.remove('lightbox-card--bachelormon');
    iconHostEl.replaceChildren(createPokeballIcon('pokeball-icon'));

    if (imgEl.getAttribute('src') !== imageUrl) {
      imgEl.src = imageUrl;
    }
    imgEl.alt = `${derbomon.name} — ${derbomon.caption}`;
    titleEl.textContent = `#${String(derbomon.number).padStart(2, '0')} ${derbomon.name}`;
    captionEl.textContent = derbomon.caption;
    captionEl.hidden = !derbomon.caption;

    badgesEl.replaceChildren(createTileBadgeCluster(tile));

    const metaParts = [];
    if (tile.photoMeta?.width && tile.photoMeta?.height) {
      metaParts.push(`${tile.photoMeta.width}×${tile.photoMeta.height}px`);
    }
    if (tile.photoMeta?.compressedSize) {
      metaParts.push(`${formatBytes(tile.photoMeta.compressedSize)} web`);
    }
    if (tile.photoMeta?.originalSize) {
      metaParts.push(`${formatBytes(tile.photoMeta.originalSize)} original`);
    }
    if (tile.updatedAt) {
      metaParts.push(`Updated ${formatShortTime(tile.updatedAt)}`);
    }
    metaEl.textContent = metaParts.join(' • ');
    metaEl.hidden = metaParts.length === 0;

    updateFooterVisibility({
      showOpenOriginal: Boolean(activeOpenOriginalHandler),
      showDownload: Boolean(activeDownloadHandler),
      showReplace: Boolean(activeReplaceHandler) && !tile.locked,
    });
  }

  function applyBachelormonContent({
    bachelormon,
    imageUrl,
    onDownloadOriginal,
    onOpenOriginal,
  }) {
    activeKind = 'bachelormon';
    activeDerbomon = null;
    activeBachelormonId = bachelormon.id;
    activeReplaceHandler = null;
    activeDownloadHandler =
      showActions && typeof onDownloadOriginal === 'function' ? onDownloadOriginal : null;
    activeOpenOriginalHandler =
      showActions && typeof onOpenOriginal === 'function' ? onOpenOriginal : null;

    lightboxCardEl.classList.add('lightbox-card--bachelormon');
    iconHostEl.replaceChildren(createGreatBallIcon('pokeball-icon'));

    if (imgEl.getAttribute('src') !== imageUrl) {
      imgEl.src = imageUrl;
    }
    imgEl.alt = bachelormon.caption
      ? `${bachelormon.name} — ${bachelormon.caption}`
      : bachelormon.name;
    titleEl.textContent = bachelormon.name;
    captionEl.textContent = bachelormon.caption || '';
    captionEl.hidden = !bachelormon.caption;

    const badgeNodes = [
      el('span', { className: 'bachelormon-pill-badge', text: 'Bachelormon' }),
    ];
    if (bachelormon.hidden) {
      badgeNodes.push(
        el('span', {
          className: 'bachelormon-pill-badge bachelormon-pill-badge--hidden',
          text: 'Hidden',
        })
      );
    }
    badgesEl.replaceChildren(...badgeNodes);

    const metaParts = [];
    if (bachelormon.photoMeta?.width && bachelormon.photoMeta?.height) {
      metaParts.push(`${bachelormon.photoMeta.width}×${bachelormon.photoMeta.height}px`);
    }
    if (bachelormon.photoMeta?.compressedSize) {
      metaParts.push(`${formatBytes(bachelormon.photoMeta.compressedSize)} web`);
    }
    if (bachelormon.photoMeta?.originalSize) {
      metaParts.push(`${formatBytes(bachelormon.photoMeta.originalSize)} original`);
    }
    if (bachelormon.createdAt) {
      metaParts.push(`Added ${formatTimestamp(bachelormon.createdAt)}`);
    }
    metaEl.textContent = metaParts.join(' • ');
    metaEl.hidden = metaParts.length === 0;

    updateFooterVisibility({
      showOpenOriginal: Boolean(activeOpenOriginalHandler),
      showDownload: Boolean(activeDownloadHandler),
      showReplace: false,
    });
  }

  function open(params) {
    previousFocus = document.activeElement;
    if (params?.kind === 'bachelormon' || params?.bachelormon) {
      applyBachelormonContent(params);
    } else {
      applyDerbomonContent(params);
    }
    dialog.hidden = false;
    document.body.classList.add('modal-open');
    closeBtn.focus();
  }

  function sync(tilesById, resolveUrl, { getReplaceHandler, getDownloadHandler } = {}) {
    if (dialog.hidden || activeKind !== 'derbomon' || !activeDerbomon) {
      return;
    }
    const tile = tilesById?.[activeDerbomon.id];
    const imageUrl = tile ? resolveUrl(tile) : null;
    if (!tile || !tileHasPhoto(tile) || !imageUrl) {
      close();
      return;
    }
    applyDerbomonContent({
      derbomon: activeDerbomon,
      tile,
      imageUrl,
      onReplace: getReplaceHandler ? getReplaceHandler(activeDerbomon, tile) : activeReplaceHandler,
      onDownloadOriginal: getDownloadHandler
        ? getDownloadHandler(activeDerbomon, tile)
        : activeDownloadHandler,
      onOpenOriginal: activeOpenOriginalHandler,
    });
  }

  function syncBachelormons(
    bachelormons,
    resolveUrl,
    { includeHidden = false, getDownloadHandler, getOpenOriginalHandler } = {}
  ) {
    if (dialog.hidden || activeKind !== 'bachelormon' || !activeBachelormonId) {
      return;
    }
    const mon = Array.isArray(bachelormons)
      ? bachelormons.find((entry) => entry.id === activeBachelormonId)
      : null;
    const imageUrl = mon ? resolveUrl(mon) : null;
    if (!mon || mon.deleted === true || (!includeHidden && mon.hidden) || !imageUrl) {
      close();
      return;
    }
    applyBachelormonContent({
      bachelormon: mon,
      imageUrl,
      onDownloadOriginal: getDownloadHandler
        ? getDownloadHandler(mon)
        : activeDownloadHandler,
      onOpenOriginal: getOpenOriginalHandler
        ? getOpenOriginalHandler(mon)
        : activeOpenOriginalHandler,
    });
  }

  function close() {
    if (dialog.hidden) {
      return;
    }
    dialog.hidden = true;
    imgEl.removeAttribute('src');
    activeKind = null;
    activeDerbomon = null;
    activeBachelormonId = null;
    activeReplaceHandler = null;
    activeDownloadHandler = null;
    activeOpenOriginalHandler = null;
    document.body.classList.remove('modal-open');
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
  }

  return { open, sync, syncBachelormons, close };
}

/**
 * Accessible confirmation modal for destructive actions (e.g., removing a photo).
 */
export function createConfirmDialog() {
  let resolver = null;
  let previousFocus = null;

  const titleEl = el('h2', { className: 'confirm-dialog__title', id: 'derbomon-confirm-title' });
  const messageEl = el('p', { className: 'confirm-dialog__message' });
  const cancelBtn = el('button', {
    type: 'button',
    className: 'btn btn--ghost',
    text: 'Cancel',
    onClick: () => finish(false),
  });
  const confirmBtn = el('button', {
    type: 'button',
    className: 'btn btn--danger',
    text: 'Remove photo',
    onClick: () => finish(true),
  });

  const backdrop = el(
    'div',
    {
      className: 'modal-backdrop',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'derbomon-confirm-title',
      hidden: true,
      onClick: (event) => {
        if (event.target === backdrop) {
          finish(false);
        }
      },
    },
    [
      el('div', { className: 'confirm-dialog' }, [
        titleEl,
        messageEl,
        el('div', { className: 'confirm-dialog__actions' }, [cancelBtn, confirmBtn]),
      ]),
    ]
  );

  document.body.appendChild(backdrop);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !backdrop.hidden) {
      finish(false);
    }
  });

  function finish(result) {
    if (backdrop.hidden) {
      return;
    }
    backdrop.hidden = true;
    document.body.classList.remove('modal-open');
    const resolve = resolver;
    resolver = null;
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
    if (resolve) {
      resolve(result);
    }
  }

  function confirm({ title, message, confirmLabel = 'Confirm' }) {
    previousFocus = document.activeElement;
    titleEl.textContent = title;
    messageEl.textContent = message;
    confirmBtn.textContent = confirmLabel;
    backdrop.hidden = false;
    document.body.classList.add('modal-open');
    cancelBtn.focus();

    return new Promise((resolve) => {
      resolver = resolve;
    });
  }

  return { confirm };
}

/**
 * Accessible modal form for creating a user-submitted Bachelormon.
 * Uses safe DOM APIs only (never innerHTML).
 *
 * @param {{
 *   onSubmit: (payload: { file: File, name: string, caption: string, setProgress: (state: { percent: number, label: string, detail?: string }) => void }) => Promise<void>,
 *   validateFile?: (file: File) => void,
 *   maxNameLength?: number,
 *   maxCaptionLength?: number,
 * }} options
 */
export function createBachelormonModal({
  onSubmit,
  validateFile,
  maxNameLength = 60,
  maxCaptionLength = 200,
}) {
  let previousFocus = null;
  let selectedFile = null;
  let previewUrl = null;
  let submitting = false;

  const fileInput = el('input', {
    id: 'bachelormon-photo-input',
    type: 'file',
    accept: 'image/*',
    className: 'file-input-hidden',
    tabindex: '-1',
  });

  const previewImg = el('img', {
    className: 'bachelormon-form__preview-img',
    alt: 'Selected Bachelormon photo preview',
    hidden: true,
  });

  const pickerPlaceholder = el('div', { className: 'bachelormon-form__picker-empty' }, [
    createCameraIcon('camera-icon'),
    el('span', { className: 'bachelormon-form__picker-title', text: 'Tap to take or pick a photo' }),
    el('span', {
      className: 'bachelormon-form__picker-hint',
      text: 'Web preview + full-resolution original saved automatically',
    }),
  ]);

  const fileMetaEl = el('div', { className: 'bachelormon-form__file-meta', hidden: true });
  const fileNameSpan = el('span', { className: 'bachelormon-form__file-name' });
  const changePhotoBtn = el('button', {
    type: 'button',
    className: 'bachelormon-form__change-btn',
    text: 'Change photo',
    onClick: () => {
      if (!submitting) {
        fileInput.click();
      }
    },
  });
  fileMetaEl.append(fileNameSpan, changePhotoBtn);

  const pickerBtn = el(
    'button',
    {
      type: 'button',
      className: 'bachelormon-form__picker',
      'aria-label': 'Choose a Bachelormon photo',
      onClick: () => {
        if (!submitting) {
          fileInput.click();
        }
      },
    },
    [pickerPlaceholder, previewImg]
  );

  const nameCounterEl = el('span', {
    className: 'bachelormon-form__counter',
    text: `0/${maxNameLength}`,
  });
  const nameInput = el('input', {
    id: 'bachelormon-name-input',
    type: 'text',
    className: 'bachelormon-form__input',
    maxlength: String(maxNameLength),
    required: true,
    autocomplete: 'off',
    placeholder: 'e.g. Kebabchu or Karstenlax',
  });

  const captionCounterEl = el('span', {
    className: 'bachelormon-form__counter',
    text: `0/${maxCaptionLength}`,
  });
  const captionInput = el('textarea', {
    id: 'bachelormon-caption-input',
    className: 'bachelormon-form__textarea',
    maxlength: String(maxCaptionLength),
    rows: '2',
    placeholder: 'Optional funny caption or assignment...',
  });

  const errorEl = el('p', {
    className: 'bachelormon-form__error',
    role: 'alert',
    hidden: true,
  });

  const progressBarEl = el('div', { className: 'upload-progress__bar' });
  const progressTrackEl = el(
    'div',
    {
      className: 'upload-progress bachelormon-form__progress-track',
      role: 'progressbar',
      'aria-label': 'Uploading Bachelormon',
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      'aria-valuenow': '0',
    },
    [progressBarEl]
  );
  const progressLabelEl = el('span', { className: 'bachelormon-form__progress-label' });
  const progressDetailEl = el('span', { className: 'bachelormon-form__progress-detail' });
  const progressBoxEl = el(
    'div',
    { className: 'bachelormon-form__progress', role: 'status', hidden: true },
    [
      el('div', { className: 'bachelormon-form__progress-top' }, [
        el('span', { className: 'spinner spinner--sm', 'aria-hidden': 'true' }),
        progressLabelEl,
        progressDetailEl,
      ]),
      progressTrackEl,
    ]
  );

  const cancelBtn = el('button', {
    type: 'button',
    className: 'btn btn--ghost',
    text: 'Cancel',
    onClick: () => close(),
  });
  const submitBtn = el('button', {
    type: 'submit',
    className: 'btn btn--bachelormon',
    text: 'Add Bachelormon',
  });
  const closeBtn = el('button', {
    type: 'button',
    className: 'lightbox__close',
    'aria-label': 'Close Add Bachelormon dialog',
    text: '×',
    onClick: () => close(),
  });

  function clearError() {
    errorEl.textContent = '';
    errorEl.hidden = true;
  }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = false;
  }

  function revokePreview() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
  }

  function setSelectedFile(file) {
    revokePreview();
    selectedFile = file || null;
    if (!selectedFile) {
      previewImg.hidden = true;
      previewImg.removeAttribute('src');
      pickerPlaceholder.hidden = false;
      fileMetaEl.hidden = true;
      fileNameSpan.textContent = '';
      pickerBtn.classList.remove('bachelormon-form__picker--filled');
      return;
    }

    previewUrl = URL.createObjectURL(selectedFile);
    previewImg.src = previewUrl;
    previewImg.hidden = false;
    pickerPlaceholder.hidden = true;
    const sizeText = formatBytes(selectedFile.size);
    const labelText = selectedFile.name
      ? `${selectedFile.name}${sizeText ? ` (${sizeText})` : ''}`
      : sizeText || 'Photo ready';
    fileNameSpan.textContent = labelText;
    fileMetaEl.hidden = false;
    pickerBtn.classList.add('bachelormon-form__picker--filled');
  }

  function updateCounters() {
    nameCounterEl.textContent = `${nameInput.value.length}/${maxNameLength}`;
    captionCounterEl.textContent = `${captionInput.value.length}/${maxCaptionLength}`;
  }

  function setProgress({ percent = 0, label = 'Uploading…', detail = '' }) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    progressBoxEl.hidden = false;
    progressLabelEl.textContent = label;
    progressDetailEl.textContent = detail;
    progressDetailEl.hidden = !detail;
    progressBarEl.style.width = `${clamped}%`;
    progressTrackEl.setAttribute('aria-valuenow', String(clamped));
  }

  function setSubmitting(next) {
    submitting = Boolean(next);
    nameInput.disabled = submitting;
    captionInput.disabled = submitting;
    fileInput.disabled = submitting;
    pickerBtn.disabled = submitting;
    changePhotoBtn.disabled = submitting;
    cancelBtn.disabled = submitting;
    closeBtn.disabled = submitting;
    submitBtn.disabled = submitting;
    submitBtn.textContent = submitting ? 'Uploading…' : 'Add Bachelormon';
    if (!submitting) {
      progressBoxEl.hidden = true;
    }
  }

  function resetForm() {
    setSelectedFile(null);
    fileInput.value = '';
    nameInput.value = '';
    captionInput.value = '';
    updateCounters();
    clearError();
    setSubmitting(false);
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0] ?? null;
    fileInput.value = '';
    if (!file) {
      return;
    }
    clearError();
    if (typeof validateFile === 'function') {
      try {
        validateFile(file);
      } catch (err) {
        showError(err?.message || 'Please select a valid photo under 25 MB.');
        return;
      }
    }
    setSelectedFile(file);
  });

  nameInput.addEventListener('input', () => {
    clearError();
    updateCounters();
  });

  captionInput.addEventListener('input', () => {
    clearError();
    updateCounters();
  });

  const formEl = el(
    'form',
    {
      className: 'bachelormon-form',
      novalidate: true,
      onSubmit: async (event) => {
        event.preventDefault();
        if (submitting) {
          return;
        }
        clearError();

        const trimmedName = nameInput.value.trim();
        const trimmedCaption = captionInput.value.trim();

        if (!selectedFile) {
          showError('Please pick or take a photo first.');
          pickerBtn.focus();
          return;
        }
        if (!trimmedName) {
          showError('Please give your Bachelormon a name.');
          nameInput.focus();
          return;
        }
        if (trimmedName.length > maxNameLength) {
          showError(`Name must be ${maxNameLength} characters or fewer.`);
          nameInput.focus();
          return;
        }
        if (trimmedCaption.length > maxCaptionLength) {
          showError(`Caption must be ${maxCaptionLength} characters or fewer.`);
          captionInput.focus();
          return;
        }

        setSubmitting(true);
        try {
          await onSubmit({
            file: selectedFile,
            name: trimmedName,
            caption: trimmedCaption,
            setProgress,
          });
          setSubmitting(false);
          resetForm();
          close({ force: true });
        } catch (err) {
          setSubmitting(false);
          showError(err?.message || 'Could not save Bachelormon. Please try again.');
        }
      },
    },
    [
      el('div', { className: 'bachelormon-form__field' }, [
        el('div', { className: 'bachelormon-form__label-row' }, [
          el('label', {
            className: 'bachelormon-form__label',
            for: 'bachelormon-photo-input',
            text: 'Photo *',
          }),
        ]),
        fileInput,
        pickerBtn,
        fileMetaEl,
      ]),
      el('div', { className: 'bachelormon-form__field' }, [
        el('div', { className: 'bachelormon-form__label-row' }, [
          el('label', {
            className: 'bachelormon-form__label',
            for: 'bachelormon-name-input',
            text: 'Bachelormon name *',
          }),
          nameCounterEl,
        ]),
        nameInput,
      ]),
      el('div', { className: 'bachelormon-form__field' }, [
        el('div', { className: 'bachelormon-form__label-row' }, [
          el('label', {
            className: 'bachelormon-form__label',
            for: 'bachelormon-caption-input',
            text: 'Caption / assignment (optional)',
          }),
          captionCounterEl,
        ]),
        captionInput,
      ]),
      errorEl,
      progressBoxEl,
      el('div', { className: 'bachelormon-form__actions' }, [cancelBtn, submitBtn]),
    ]
  );

  const backdrop = el(
    'div',
    {
      className: 'modal-backdrop',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'add-bachelormon-title',
      hidden: true,
      onClick: (event) => {
        if (event.target === backdrop) {
          close();
        }
      },
    },
    [
      el('div', { className: 'bachelormon-modal' }, [
        el('div', { className: 'bachelormon-modal__header' }, [
          el('div', { className: 'bachelormon-modal__title-group' }, [
            createGreatBallIcon('pokeball-icon'),
            el('h2', {
              id: 'add-bachelormon-title',
              className: 'bachelormon-modal__title',
              text: 'Add a Bachelormon',
            }),
          ]),
          closeBtn,
        ]),
        el('p', {
          className: 'bachelormon-modal__subtitle',
          text: 'Share a wild sighting or bonus funny pic from Krakau — doesn’t affect the 15-Derbomon score.',
        }),
        formEl,
      ]),
    ]
  );

  document.body.appendChild(backdrop);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !backdrop.hidden) {
      close();
    }
  });

  function open() {
    previousFocus = document.activeElement;
    resetForm();
    backdrop.hidden = false;
    document.body.classList.add('modal-open');
    pickerBtn.focus();
  }

  function close({ force = false } = {}) {
    if (backdrop.hidden || (submitting && !force)) {
      return;
    }
    backdrop.hidden = true;
    revokePreview();
    document.body.classList.remove('modal-open');
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
  }

  function dispose() {
    revokePreview();
  }

  return { open, close, dispose };
}
