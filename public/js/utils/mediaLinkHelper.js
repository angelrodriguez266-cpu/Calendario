/**
 * Utilidades seguras para validar, clasificar y renderizar enlaces de video o
 * recursos externos (YouTube, Vimeo, Google Drive, Loom, Spotify, MP4 directo o web).
 */

function escapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Normaliza y valida una URL ingresada por el administrador.
 * Solo acepta protocolos http: y https:.
 * Si el usuario pega "www.youtube.com/..." o "youtu.be/...", antepone "https://".
 */
export function normalizeExternalUrl(rawValue) {
  const trimmed = String(rawValue ?? '').trim();
  if (!trimmed) return { valid: true, url: '' };

  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return {
      valid: false,
      url: '',
      error: 'El enlace debe comenzar con https:// o http://.',
    };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([/?#].*)?$/.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return {
        valid: false,
        url: '',
        error: 'Ingresa un enlace válido (por ejemplo: https://youtu.be/... o https://drive.google.com/...).',
      };
    }
  }

  if (candidate.length > 2048) {
    return {
      valid: false,
      url: '',
      error: 'El enlace es demasiado largo (máximo 2048 caracteres).',
    };
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        url: '',
        error: 'Solo se permiten enlaces http:// o https://.',
      };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return {
        valid: false,
        url: '',
        error: 'El enlace no parece tener un dominio válido.',
      };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return {
      valid: false,
      url: '',
      error: 'El enlace ingresado no es una URL válida.',
    };
  }
}

function parseYouTubeTimestampSeconds(rawTime) {
  if (!rawTime) return null;
  if (/^\d+$/.test(rawTime)) return Number(rawTime);
  const match = rawTime.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (!match) return null;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : null;
}

function getFriendlyPlatformName(hostname) {
  const host = hostname.replace(/^www\./, '').toLowerCase();
  if (host.includes('tiktok.com')) return 'TikTok';
  if (host.includes('instagram.com')) return 'Instagram';
  if (host.includes('photos.google.com') || host === 'photos.app.goo.gl') return 'Google Fotos';
  if (host.includes('drive.google.com')) return 'Google Drive';
  if (host.includes('canva.com')) return 'Canva';
  if (host.includes('onedrive.live.com') || host === '1drv.ms') return 'OneDrive';
  if (host.includes('dropbox.com')) return 'Dropbox';
  if (host.includes('icloud.com')) return 'iCloud';
  if (host.includes('spotify.com')) return 'Spotify';
  if (host.includes('soundcloud.com')) return 'SoundCloud';
  return host;
}

/**
 * Clasifica una URL ya válida para saber si se puede reproducir embebida
 * o si debe mostrarse como una tarjeta elegante con botón externo.
 */
export function parseMediaLink(rawUrl) {
  const normalized = normalizeExternalUrl(rawUrl);
  if (!normalized.valid || !normalized.url) return null;

  let parsed;
  try {
    parsed = new URL(normalized.url);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  const pathname = parsed.pathname || '';

  // 1. YouTube (watch, youtu.be, shorts, embed, live)
  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    let videoId = '';
    let isShorts = false;

    if (host === 'youtu.be') {
      videoId = pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else if (pathname === '/watch') {
      videoId = parsed.searchParams.get('v') || '';
    } else if (pathname.startsWith('/shorts/')) {
      videoId = pathname.split('/')[2] || '';
      isShorts = true;
    } else if (pathname.startsWith('/embed/')) {
      videoId = pathname.split('/')[2] || '';
    } else if (pathname.startsWith('/live/')) {
      videoId = pathname.split('/')[2] || '';
    }

    if (/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
      const startSeconds = parseYouTubeTimestampSeconds(
        parsed.searchParams.get('t') || parsed.searchParams.get('start')
      );
      const startParam = startSeconds ? `&start=${startSeconds}` : '';
      return {
        kind: 'embed',
        provider: isShorts ? 'YouTube Shorts' : 'YouTube',
        url: normalized.url,
        embedUrl: `https://www.youtube.com/embed/${videoId}?rel=0${startParam}`,
        aspect: isShorts ? 'vertical' : 'video',
        defaultButtonLabel: 'Abrir en YouTube',
        hintText: isShorts
          ? 'YouTube Shorts detectado — se reproducirá directamente en la sorpresa'
          : 'YouTube detectado — se reproducirá directamente en la sorpresa',
      };
    }
  }

  // 2. Vimeo (vimeo.com/123456789 o vimeo.com/123456789/hash o player.vimeo.com/video/123456789)
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const vimeoMatch = pathname.match(/^\/(?:video\/|manage\/videos\/)?(\d{5,15})(?:\/([a-zA-Z0-9]+))?/);
    if (vimeoMatch) {
      const videoId = vimeoMatch[1];
      const hash = vimeoMatch[2] || parsed.searchParams.get('h') || '';
      const hashQuery = hash && /^[a-zA-Z0-9]+$/.test(hash) ? `?h=${encodeURIComponent(hash)}` : '';
      return {
        kind: 'embed',
        provider: 'Vimeo',
        url: normalized.url,
        embedUrl: `https://player.vimeo.com/video/${videoId}${hashQuery}`,
        aspect: 'video',
        defaultButtonLabel: 'Abrir en Vimeo',
        hintText: 'Vimeo detectado — se reproducirá directamente en la sorpresa',
      };
    }
  }

  // 3. Google Drive (drive.google.com/file/d/ID/view o /open?id=ID o /uc?id=ID)
  if (host === 'drive.google.com') {
    let fileId = '';
    const fileMatch = pathname.match(/^\/file\/d\/([A-Za-z0-9_-]{10,80})/);
    if (fileMatch) {
      fileId = fileMatch[1];
    } else if (pathname === '/open' || pathname === '/uc') {
      fileId = parsed.searchParams.get('id') || '';
    }

    if (/^[A-Za-z0-9_-]{10,80}$/.test(fileId)) {
      return {
        kind: 'embed',
        provider: 'Google Drive',
        url: normalized.url,
        embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
        aspect: 'video',
        defaultButtonLabel: 'Abrir en Google Drive',
        hintText:
          'Google Drive detectado — se reproducirá embebido (recuerda poner el archivo en "Cualquier persona con el enlace")',
      };
    }
  }

  // 4. Loom (loom.com/share/ID o loom.com/embed/ID)
  if (host === 'loom.com') {
    const loomMatch = pathname.match(/^\/(?:share|embed)\/([a-fA-F0-9]{16,40})/);
    if (loomMatch) {
      return {
        kind: 'embed',
        provider: 'Loom',
        url: normalized.url,
        embedUrl: `https://www.loom.com/embed/${loomMatch[1]}`,
        aspect: 'video',
        defaultButtonLabel: 'Abrir en Loom',
        hintText: 'Loom detectado — se reproducirá directamente en la sorpresa',
      };
    }
  }

  // 5. Spotify (open.spotify.com/track|playlist|album|episode/ID)
  if (host === 'open.spotify.com') {
    const spotifyMatch = pathname.match(
      /^\/(?:intl-[a-z]{2}\/)?(track|playlist|album|episode)\/([A-Za-z0-9]{10,32})/
    );
    if (spotifyMatch) {
      const itemType = spotifyMatch[1];
      const itemId = spotifyMatch[2];
      return {
        kind: 'embed',
        provider: 'Spotify',
        url: normalized.url,
        embedUrl: `https://open.spotify.com/embed/${itemType}/${itemId}`,
        aspect: itemType === 'track' || itemType === 'episode' ? 'audio-compact' : 'audio-tall',
        defaultButtonLabel: 'Abrir en Spotify',
        hintText: 'Spotify detectado — se mostrará el reproductor integrado',
      };
    }
  }

  // 6. Enlace directo a archivo de video (.mp4, .webm, .mov, .m4v, .ogv)
  if (/\.(mp4|webm|mov|m4v|ogv)$/i.test(pathname)) {
    return {
      kind: 'direct-video',
      provider: 'Video directo',
      url: normalized.url,
      embedUrl: null,
      aspect: 'video',
      defaultButtonLabel: 'Abrir video',
      hintText: 'Enlace directo a video detectado — se reproducirá en el reproductor integrado',
    };
  }

  // 7. Cualquier otro enlace externo (TikTok, Instagram, Google Fotos, Canva, OneDrive, web...)
  const provider = getFriendlyPlatformName(parsed.hostname);
  return {
    kind: 'external',
    provider,
    url: normalized.url,
    embedUrl: null,
    aspect: 'card',
    defaultButtonLabel: `Abrir en ${provider}`,
    hintText: `Enlace externo (${provider}) — se mostrará como una tarjeta elegante con botón para abrirlo`,
  };
}

const EXTERNAL_ICON_SVG = `
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M15 3h6v6"></path>
    <path d="M10 14 21 3"></path>
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
  </svg>
`;

const PLAY_LINK_ICON_SVG = `
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
  </svg>
`;

/**
 * Renderiza el bloque HTML del enlace tanto para la vista pública de María
 * como para la vista previa fiel en el panel de administración.
 */
export function renderMediaLinkHtml({ url, label, title }) {
  const info = parseMediaLink(url);
  if (!info) return '';

  const customLabel = String(label ?? '').trim();
  const displayCaption = customLabel || info.provider;
  const buttonText = customLabel || info.defaultButtonLabel;
  const iframeTitle = escapeAttr(customLabel || title || `Contenido en ${info.provider}`);

  if (info.kind === 'embed' && info.embedUrl) {
    const frameClass =
      info.aspect === 'vertical'
        ? 'surprise-modal__embed-frame surprise-modal__embed-frame--vertical'
        : info.aspect === 'audio-compact'
          ? 'surprise-modal__embed-frame surprise-modal__embed-frame--spotify-compact'
          : info.aspect === 'audio-tall'
            ? 'surprise-modal__embed-frame surprise-modal__embed-frame--spotify-tall'
            : 'surprise-modal__embed-frame';

    return `
      <div class="surprise-modal__media surprise-modal__link-embed">
        <div class="${frameClass}">
          <iframe
            src="${escapeAttr(info.embedUrl)}"
            title="${iframeTitle}"
            loading="lazy"
            referrerpolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowfullscreen
          ></iframe>
        </div>
        <div class="surprise-modal__media-footer">
          <span class="surprise-modal__media-name">${escapeAttr(displayCaption)}</span>
          <a
            href="${escapeAttr(info.url)}"
            target="_blank"
            rel="noopener noreferrer"
            class="surprise-modal__media-download"
          >
            ${EXTERNAL_ICON_SVG}
            <span>${escapeAttr(info.defaultButtonLabel)}</span>
          </a>
        </div>
      </div>
    `;
  }

  if (info.kind === 'direct-video') {
    return `
      <div class="surprise-modal__media">
        <video controls playsinline preload="metadata" class="surprise-modal__video">
          <source src="${escapeAttr(info.url)}" />
        </video>
        <div class="surprise-modal__media-footer">
          <span class="surprise-modal__media-name">${escapeAttr(displayCaption)}</span>
          <a
            href="${escapeAttr(info.url)}"
            target="_blank"
            rel="noopener noreferrer"
            class="surprise-modal__media-download"
          >
            ${EXTERNAL_ICON_SVG}
            <span>${escapeAttr(buttonText)}</span>
          </a>
        </div>
      </div>
    `;
  }

  // Enlace externo genérico (tarjeta editorial elegante)
  return `
    <div class="surprise-modal__link-card">
      <div class="surprise-modal__link-card-info">
        <span class="surprise-modal__link-card-icon">${PLAY_LINK_ICON_SVG}</span>
        <div class="surprise-modal__link-card-text">
          <span class="surprise-modal__link-card-kicker">${escapeAttr(info.provider)}</span>
          <span class="surprise-modal__link-card-title">${escapeAttr(customLabel || 'Enlace especial de hoy')}</span>
        </div>
      </div>
      <a
        href="${escapeAttr(info.url)}"
        target="_blank"
        rel="noopener noreferrer"
        class="surprise-modal__pdf-action surprise-modal__link-card-btn"
      >
        ${EXTERNAL_ICON_SVG}
        <span>${escapeAttr(customLabel || 'Abrir enlace')}</span>
      </a>
    </div>
  `;
}
