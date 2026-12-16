import {
  adminFetchJson,
  CONTENT_TYPE_LABELS,
  escapeHtml,
  formatBytes,
  uploadAdminFileWithProgress,
} from '../adminApi.js';
import { lucide } from '../lucideIcons.js';
import { normalizeExternalUrl, parseMediaLink } from '../../utils/mediaLinkHelper.js';
import { openSurprisePreviewModal } from './SurprisePreviewModal.js';

function isoToBogotaDatetimeLocal(isoString, dayNumber) {
  if (!isoString) {
    return `2026-12-${String(dayNumber).padStart(2, '0')}T00:00`;
  }
  try {
    const d = new Date(isoString);
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const parts = Object.fromEntries(
      fmt.formatToParts(d).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value])
    );
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  } catch {
    return `2026-12-${String(dayNumber).padStart(2, '0')}T00:00`;
  }
}

export async function mountSurpriseEditor(
  container,
  { dayNumber = 1, onSaved, onDeleted, onDayChange, showToast, confirmDialog }
) {
  container.innerHTML = `<div class="admin-panel"><p>Cargando editor del Día ${dayNumber}...</p></div>`;

  const detailRes = await adminFetchJson(`/api/admin/surprises/${dayNumber}`);
  if (!detailRes.ok) {
    container.innerHTML = `
      <div class="admin-alert admin-alert--error">
        <span>${lucide.alert}</span>
        <span>${escapeHtml(detailRes.data.error || 'No se pudo cargar este día.')}</span>
      </div>
    `;
    return () => {};
  }

  const initialDay = detailRes.data.day;
  const initialSurprise = detailRes.data.surprise;
  let currentFiles = Array.isArray(detailRes.data.files) ? [...detailRes.data.files] : [];

  const buildInitialCoupons = (rawData) => {
    const existing = Array.isArray(rawData?.coupons) ? rawData.coupons : [];
    const legacyOpts = Array.isArray(rawData?.options) ? rawData.options : [];
    const c1 = existing.find((c) => c?.id === 'coupon_1') || {};
    const c2 = existing.find((c) => c?.id === 'coupon_2') || {};
    return [
      {
        id: 'coupon_1',
        title: c1.title || legacyOpts[0] || '',
        description: c1.description || '',
        fileId: c1.fileId || null,
      },
      {
        id: 'coupon_2',
        title: c2.title || legacyOpts[1] || '',
        description: c2.description || '',
        fileId: c2.fileId || null,
      },
    ];
  };

  const isMilestoneDay = dayNumber === 24 || dayNumber === 25 || dayNumber === 31;
  const milestoneTitle =
    dayNumber === 24
      ? 'Nochebuena (Día 24)'
      : dayNumber === 25
        ? 'Navidad (Día 25)'
        : dayNumber === 31
          ? 'Gran Cierre (Día 31)'
          : null;

  const initialCoupons = buildInitialCoupons(initialSurprise?.content_data);
  const hasExistingCoupons = initialCoupons.some((c) => c.title || c.fileId);

  const formState = {
    dayNumber,
    unlockLocal: isoToBogotaDatetimeLocal(initialDay?.unlock_at, dayNumber),
    title: initialSurprise?.title || '',
    subtitle: initialSurprise?.subtitle || '',
    description: initialSurprise?.description || '',
    contentType: initialSurprise?.content_type || (isMilestoneDay ? 'special' : 'letter'),
    status: initialSurprise?.status || 'draft',
    contentData: {
      ...(initialSurprise?.content_data || {}),
      highlightStyle:
        initialSurprise?.content_data?.highlightStyle || (isMilestoneDay ? 'edition' : 'gold'),
      includeCoupons:
        typeof initialSurprise?.content_data?.includeCoupons === 'boolean'
          ? initialSurprise.content_data.includeCoupons
          : hasExistingCoupons,
      coupons: initialCoupons,
    },
    autosaveEnabled: false,
  };

  let autosaveTimer = null;

  const getVideoLinkStatusMeta = (rawUrl) => {
    const trimmed = String(rawUrl ?? '').trim();
    if (!trimmed) {
      return {
        tone: 'empty',
        text: '',
        validUrl: '',
      };
    }
    const check = normalizeExternalUrl(trimmed);
    if (!check.valid) {
      return {
        tone: 'error',
        text: check.error || 'El enlace no es válido.',
        validUrl: '',
      };
    }
    const parsed = parseMediaLink(check.url);
    return {
      tone: 'ok',
      text: parsed?.hintText || 'Enlace válido listo para guardar.',
      validUrl: check.url,
    };
  };

  const renderExternalLinkFields = ({ isPrimaryVideo = false } = {}) => {
    const d = formState.contentData;
    const currentUrl = typeof d.videoUrl === 'string' ? d.videoUrl : '';
    const currentLabel = typeof d.videoLinkLabel === 'string' ? d.videoLinkLabel : '';
    const statusMeta = getVideoLinkStatusMeta(currentUrl);

    return `
      <div class="admin-alert admin-alert--warning editor-grid__full">
        <span>${lucide.link}</span>
        <span>
          ${
            isPrimaryVideo
              ? '<strong>Más fácil que subir un video:</strong> pega aquí un enlace de YouTube, Google Drive, Vimeo, Loom, Spotify o cualquier web. Los videos de YouTube, Drive y Vimeo se reproducen directo dentro de la sorpresa. Subir un archivo abajo es totalmente opcional.'
              : '<strong>Enlace en vez de video:</strong> si quieres incluir un video o sorpresa de este día mediante enlace (YouTube, Google Drive, Vimeo, Spotify o cualquier página) sin subir archivos pesados, pégalo aquí.'
          }
        </span>
      </div>

      <div class="admin-field editor-grid__full">
        <label for="ed-video-url" class="admin-label">
          ${isPrimaryVideo ? 'Enlace del video o página (URL)' : 'Enlace de video o página externa (opcional)'}
        </label>
        <div class="editor-link-row">
          <div class="admin-input-wrap" style="flex:1;">
            ${lucide.link}
            <input
              id="ed-video-url"
              type="url"
              class="admin-input"
              placeholder="Ej: https://youtu.be/... o https://drive.google.com/file/d/..."
              value="${escapeHtml(currentUrl)}"
            />
          </div>
          <a
            id="ed-video-test-link"
            href="${escapeHtml(statusMeta.validUrl || '#')}"
            target="_blank"
            rel="noopener noreferrer"
            class="admin-btn admin-btn--secondary admin-btn--sm"
            style="text-decoration:none;white-space:nowrap;"
            ${statusMeta.validUrl ? '' : 'hidden'}
          >
            ${lucide.externalLink}
            <span>Probar enlace</span>
          </a>
        </div>
        <div
          id="ed-video-url-status"
          class="editor-link-status ${statusMeta.tone === 'error' ? 'editor-link-status--error' : statusMeta.tone === 'ok' ? 'editor-link-status--ok' : ''}"
          ${statusMeta.text ? '' : 'hidden'}
        >${escapeHtml(statusMeta.text)}</div>
      </div>

      <div class="admin-field editor-grid__full">
        <label for="ed-video-link-label" class="admin-label">Texto del botón o título del enlace (opcional)</label>
        <input
          id="ed-video-link-label"
          type="text"
          class="admin-input"
          maxlength="120"
          placeholder="Ej: Ver nuestro video especial"
          value="${escapeHtml(currentLabel)}"
        />
      </div>
    `;
  };

  const renderDynamicTypeFields = () => {
    const d = formState.contentData;
    switch (formState.contentType) {
      case 'letter':
        return `
          <div class="admin-field editor-grid__full">
            <label for="ed-letter-body" class="admin-label">Texto completo de la carta</label>
            <textarea id="ed-letter-body" class="admin-textarea" style="min-height:170px;" placeholder="Escribe tu carta para María...">${escapeHtml(d.letterBody || '')}</textarea>
          </div>
          <div class="admin-field editor-grid__full">
            <label for="ed-letter-signature" class="admin-label">Firma</label>
            <input id="ed-letter-signature" type="text" class="admin-input" placeholder="Con todo mi cariño, Ángel" value="${escapeHtml(d.signature || '')}" />
          </div>
        `;
      case 'video':
        return renderExternalLinkFields({ isPrimaryVideo: true });
      case 'audio':
        return `
          <div class="admin-alert admin-alert--warning editor-grid__full">
            <span>${lucide.music}</span>
            <span>Adjunta abajo tu archivo de audio (MP3, WAV o M4A) y opcionalmente una imagen asociada.</span>
          </div>
        `;
      case 'gallery':
        return `
          <div class="admin-alert admin-alert--warning editor-grid__full">
            <span>${lucide.image}</span>
            <span>Puedes subir una o varias fotografías (JPG, PNG, WEBP) arrastrándolas juntas a la zona de carga.</span>
          </div>
        `;
      case 'coupon': {
        const coupons = Array.isArray(d.coupons) && d.coupons.length === 2
          ? d.coupons
          : buildInitialCoupons(d);
        const selectedId = d.selectedCouponId || null;
        const selectedAt = d.selectedAt || null;
        const selectedObj = coupons.find((c) => c.id === selectedId);

        const renderCouponSlot = (coupon, idx) => {
          const num = idx + 1;
          const linkedFile = coupon.fileId
            ? currentFiles.find((f) => f.id === coupon.fileId)
            : null;
          const isSelectedByMaria = selectedId === coupon.id;
          const isBlockedByMaria = Boolean(selectedId && selectedId !== coupon.id);

          return `
            <div class="coupon-builder-card ${isSelectedByMaria ? 'coupon-builder-card--selected' : ''}">
              <div class="coupon-builder-card__head">
                <span class="coupon-builder-card__badge">${lucide.ticket}<span>Cupón ${num}</span></span>
                ${
                  isSelectedByMaria
                    ? `<span class="status-pill status-pill--published">Elegido por María</span>`
                    : isBlockedByMaria
                      ? `<span class="status-pill status-pill--draft">Bloqueado</span>`
                      : `<span class="status-pill status-pill--scheduled">Disponible</span>`
                }
              </div>

              <div class="admin-field">
                <label for="ed-coupon-${num}-title" class="admin-label">Título del cupón ${num} *</label>
                <input
                  id="ed-coupon-${num}-title"
                  type="text"
                  class="admin-input"
                  placeholder="${num === 1 ? 'Ej: Cena romántica donde tú elijas' : 'Ej: Tarde de cine, manta y tu postre favorito'}"
                  value="${escapeHtml(coupon.title || '')}"
                />
              </div>

              <div class="admin-field">
                <label for="ed-coupon-${num}-desc" class="admin-label">Descripción breve (opcional)</label>
                <textarea
                  id="ed-coupon-${num}-desc"
                  class="admin-textarea"
                  style="min-height:74px;"
                  placeholder="Detalle especial de esta opción..."
                >${escapeHtml(coupon.description || '')}</textarea>
              </div>

              <div class="admin-field">
                <label class="admin-label">Archivo descargable del cupón ${num} (PDF o imagen)</label>
                ${
                  linkedFile
                    ? `
                      <div class="coupon-file-pill">
                        <div class="coupon-file-pill__info">
                          ${(linkedFile.file_type || '').startsWith('image/') ? lucide.image : lucide.fileText}
                          <div>
                            <div class="coupon-file-pill__name" title="${escapeHtml(linkedFile.file_name)}">${escapeHtml(linkedFile.file_name)}</div>
                            <div class="coupon-file-pill__size">${formatBytes(linkedFile.file_size)}</div>
                          </div>
                        </div>
                        <div class="coupon-file-pill__actions">
                          ${
                            linkedFile.signed_url
                              ? `<a href="${escapeHtml(linkedFile.signed_url)}" target="_blank" rel="noopener noreferrer" class="admin-btn admin-btn--secondary admin-btn--sm" style="text-decoration:none;">Ver</a>`
                              : ''
                          }
                          <button type="button" class="admin-btn admin-btn--danger admin-btn--sm" data-coupon-clear-file="${coupon.id}" title="Desvincular archivo">${lucide.x}</button>
                        </div>
                      </div>
                    `
                    : `<p style="font-size:0.82rem;color:var(--negro-calido-62);margin:0;">Sin archivo asignado aún.</p>`
                }

                <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-top:0.45rem;">
                  <button type="button" class="admin-btn admin-btn--secondary admin-btn--sm" data-coupon-upload-btn="${coupon.id}">
                    ${lucide.upload}
                    <span>${linkedFile ? 'Cambiar archivo' : `Subir archivo Cupón ${num}`}</span>
                  </button>
                  <input
                    type="file"
                    hidden
                    data-coupon-file-input="${coupon.id}"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                  />
                  ${
                    currentFiles.length > 0
                      ? `
                        <select class="admin-select" style="flex:1;min-width:150px;padding:0.4rem 0.6rem;font-size:0.82rem;" data-coupon-file-select="${coupon.id}" aria-label="Elegir archivo ya subido para cupón ${num}">
                          <option value="">O elegir archivo ya subido...</option>
                          ${currentFiles
                            .map(
                              (f) =>
                                `<option value="${escapeHtml(f.id)}" ${coupon.fileId === f.id ? 'selected' : ''}>${escapeHtml(f.file_name)}</option>`
                            )
                            .join('')}
                        </select>
                      `
                      : ''
                  }
                </div>
                <span class="coupon-upload-status" data-coupon-upload-status="${coupon.id}" hidden></span>
              </div>
            </div>
          `;
        };

        return `
          <div class="admin-alert admin-alert--warning editor-grid__full">
            <span>${lucide.ticket}</span>
            <span>
              <strong>Sistema de elección exclusiva (1 de 2):</strong> sube ambos cupones aquí. Cuando María elija uno para redimirlo, podrá ver y descargar únicamente ese archivo y el otro cupón quedará bloqueado automáticamente en el servidor.
            </span>
          </div>

          <div class="coupon-choice-banner editor-grid__full">
            ${
              selectedId
                ? `
                  <div>
                    <strong>Elección de María registrada:</strong>
                    <span>${escapeHtml(selectedObj?.title || selectedId)}</span>
                    ${selectedAt ? `<small style="display:block;opacity:0.75;">Elegido el ${escapeHtml(selectedAt.replace('T', ' ').slice(0, 16))} (hora Colombia)</small>` : ''}
                  </div>
                  <button type="button" id="ed-reset-coupon-choice" class="admin-btn admin-btn--danger admin-btn--sm">
                    <span>Reiniciar elección</span>
                  </button>
                `
                : `
                  <div>
                    <strong>Estado actual:</strong> María aún no ha elegido ninguno de los dos cupones.
                  </div>
                `
            }
          </div>

          <div class="coupon-builder-grid editor-grid__full">
            ${coupons.map((c, idx) => renderCouponSlot(c, idx)).join('')}
          </div>

          <div class="admin-field editor-grid__full">
            <label for="ed-coupon-redemption" class="admin-label">Nota especial para la redención (opcional)</label>
            <input id="ed-coupon-redemption" type="text" class="admin-input" placeholder="Ej: Elige con el corazón — podrás descargar tu cupón para redimirlo cuando tú quieras" value="${escapeHtml(d.redemptionNote || '')}" />
          </div>
        `;
      }
      case 'special':
      default: {
        const includeCoupons = Boolean(d.includeCoupons);
        const coupons =
          Array.isArray(d.coupons) && d.coupons.length === 2
            ? d.coupons
            : buildInitialCoupons(d);
        const selectedId = d.selectedCouponId || null;
        const selectedAt = d.selectedAt || null;
        const selectedObj = coupons.find((c) => c.id === selectedId);

        const renderSpecialCouponSlot = (coupon, idx) => {
          const num = idx + 1;
          const linkedFile = coupon.fileId
            ? currentFiles.find((f) => f.id === coupon.fileId)
            : null;
          const isSelectedByMaria = selectedId === coupon.id;
          const isBlockedByMaria = Boolean(selectedId && selectedId !== coupon.id);

          return `
            <div class="coupon-builder-card ${isSelectedByMaria ? 'coupon-builder-card--selected' : ''}">
              <div class="coupon-builder-card__head">
                <span class="coupon-builder-card__badge">${lucide.ticket}<span>Cupón ${num}</span></span>
                ${
                  isSelectedByMaria
                    ? `<span class="status-pill status-pill--published">Elegido por María</span>`
                    : isBlockedByMaria
                      ? `<span class="status-pill status-pill--draft">Bloqueado</span>`
                      : `<span class="status-pill status-pill--scheduled">Disponible</span>`
                }
              </div>
              <div class="admin-field">
                <label for="ed-coupon-${num}-title" class="admin-label">Título del cupón ${num}</label>
                <input id="ed-coupon-${num}-title" type="text" class="admin-input" placeholder="Título del cupón ${num}" value="${escapeHtml(coupon.title || '')}" />
              </div>
              <div class="admin-field">
                <label for="ed-coupon-${num}-desc" class="admin-label">Descripción breve (opcional)</label>
                <textarea id="ed-coupon-${num}-desc" class="admin-textarea" style="min-height:68px;" placeholder="Detalle de esta opción...">${escapeHtml(coupon.description || '')}</textarea>
              </div>
              <div class="admin-field">
                <label class="admin-label">Archivo del cupón ${num} (PDF o imagen)</label>
                ${
                  linkedFile
                    ? `
                      <div class="coupon-file-pill">
                        <div class="coupon-file-pill__info">
                          ${(linkedFile.file_type || '').startsWith('image/') ? lucide.image : lucide.fileText}
                          <div>
                            <div class="coupon-file-pill__name" title="${escapeHtml(linkedFile.file_name)}">${escapeHtml(linkedFile.file_name)}</div>
                            <div class="coupon-file-pill__size">${formatBytes(linkedFile.file_size)}</div>
                          </div>
                        </div>
                        <div class="coupon-file-pill__actions">
                          <button type="button" class="admin-btn admin-btn--danger admin-btn--sm" data-coupon-clear-file="${coupon.id}" title="Desvincular archivo">${lucide.x}</button>
                        </div>
                      </div>
                    `
                    : `<p style="font-size:0.82rem;color:var(--negro-calido-62);margin:0;">Sin archivo asignado aún.</p>`
                }
                <div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-top:0.45rem;">
                  <button type="button" class="admin-btn admin-btn--secondary admin-btn--sm" data-coupon-upload-btn="${coupon.id}">
                    ${lucide.upload}<span>${linkedFile ? 'Cambiar archivo' : `Subir Cupón ${num}`}</span>
                  </button>
                  <input type="file" hidden data-coupon-file-input="${coupon.id}" accept=".pdf,.jpg,.jpeg,.png,.webp" />
                  ${
                    currentFiles.length > 0
                      ? `
                        <select class="admin-select" style="flex:1;min-width:140px;padding:0.4rem 0.6rem;font-size:0.82rem;" data-coupon-file-select="${coupon.id}">
                          <option value="">O elegir archivo subido...</option>
                          ${currentFiles.map((f) => `<option value="${escapeHtml(f.id)}" ${coupon.fileId === f.id ? 'selected' : ''}>${escapeHtml(f.file_name)}</option>`).join('')}
                        </select>
                      `
                      : ''
                  }
                </div>
                <span class="coupon-upload-status" data-coupon-upload-status="${coupon.id}" hidden></span>
              </div>
            </div>
          `;
        };

        return `
          <div class="admin-alert admin-alert--warning editor-grid__full">
            <span>${lucide.sparkles}</span>
            <span>
              <strong>${milestoneTitle ? `Edición Especial · ${milestoneTitle}` : 'Sorpresa Especial Multicontenido'}:</strong>
              puedes combinar <strong>carta, firma, varias fotografías, videos, audios, documentos PDF</strong> e incluso <strong>2 cupones exclusivos</strong> todos juntos en este mismo día. Arrastra o selecciona todos los archivos que quieras en la zona de carga de abajo; María los verá organizados por capítulos con diseño de gala.
            </span>
          </div>

          <div class="admin-field editor-grid__full">
            <label for="ed-special-style" class="admin-label">Estilo visual de gala</label>
            <select id="ed-special-style" class="admin-select">
              <option value="edition" ${d.highlightStyle === 'edition' ? 'selected' : ''}>Edición especial de gala (automática para 24 Nochebuena, 25 Navidad y 31 Cierre)</option>
              <option value="night" ${d.highlightStyle === 'night' ? 'selected' : ''}>Noche navideña (verde noche y oro champán)</option>
              <option value="gold" ${d.highlightStyle === 'gold' || !d.highlightStyle ? 'selected' : ''}>Destacado editorial marfil y oro</option>
            </select>
          </div>

          <div class="admin-field editor-grid__full">
            <label for="ed-letter-body" class="admin-label">Carta especial (opcional — se combina con tus archivos)</label>
            <textarea id="ed-letter-body" class="admin-textarea" style="min-height:150px;" placeholder="Escribe unas palabras especiales para este gran día...">${escapeHtml(d.letterBody || '')}</textarea>
          </div>

          <div class="admin-field editor-grid__full">
            <label for="ed-letter-signature" class="admin-label">Firma manuscrita (opcional)</label>
            <input id="ed-letter-signature" type="text" class="admin-input" placeholder="Con todo mi amor, Ángel" value="${escapeHtml(d.signature || '')}" />
          </div>

          <div class="admin-field editor-grid__full" style="padding:0.85rem 1rem;border-radius:10px;border:1px solid var(--oro-champan-55);background:rgba(243,235,221,0.45);">
            <label style="display:inline-flex;align-items:center;gap:0.55rem;cursor:pointer;font-weight:500;color:var(--color-verde-noche);">
              <input type="checkbox" id="ed-special-include-coupons" ${includeCoupons ? 'checked' : ''} />
              <span>Incluir también 2 cupones exclusivos (elige 1 de 2) en este día especial</span>
            </label>
          </div>

          ${
            includeCoupons
              ? `
                <div class="coupon-choice-banner editor-grid__full">
                  ${
                    selectedId
                      ? `
                        <div>
                          <strong>Elección de María registrada:</strong>
                          <span>${escapeHtml(selectedObj?.title || selectedId)}</span>
                          ${selectedAt ? `<small style="display:block;opacity:0.75;">Elegido el ${escapeHtml(selectedAt.replace('T', ' ').slice(0, 16))} (Colombia)</small>` : ''}
                        </div>
                        <button type="button" id="ed-reset-coupon-choice" class="admin-btn admin-btn--danger admin-btn--sm">
                          <span>Reiniciar elección</span>
                        </button>
                      `
                      : `<div><strong>Cupones integrados:</strong> María aún no ha elegido ninguno de los dos.</div>`
                  }
                </div>
                <div class="coupon-builder-grid editor-grid__full">
                  ${coupons.map((c, idx) => renderSpecialCouponSlot(c, idx)).join('')}
                </div>
                <div class="admin-field editor-grid__full">
                  <label for="ed-coupon-redemption" class="admin-label">Nota especial para la redención (opcional)</label>
                  <input id="ed-coupon-redemption" type="text" class="admin-input" placeholder="Ej: Elige solo uno con el corazón para redimirlo cuando quieras" value="${escapeHtml(d.redemptionNote || '')}" />
                </div>
              `
              : ''
          }
        `;
      }
    }
  };

  const renderFilesGrid = () => {
    if (currentFiles.length === 0) {
      return `<p style="font-size:0.86rem;color:var(--negro-calido-62);">Aún no hay archivos adjuntos para este día.</p>`;
    }
    return `
      <div class="file-cards-grid">
        ${currentFiles
          .map((file) => {
            const isImg = (file.file_type || '').startsWith('image/');
            const isVid = (file.file_type || '').startsWith('video/');
            const isAud = (file.file_type || '').startsWith('audio/');
            const preview = isImg && file.signed_url
              ? `<img src="${escapeHtml(file.signed_url)}" alt="${escapeHtml(file.file_name)}" />`
              : isVid
                ? lucide.film
                : isAud
                  ? lucide.music
                  : lucide.fileText;

            return `
              <div class="file-card" data-file-card="${escapeHtml(file.id)}">
                <div class="file-card__preview">${preview}</div>
                <div class="file-card__body">
                  <div class="file-card__name" title="${escapeHtml(file.file_name)}">${escapeHtml(file.file_name)}</div>
                  <div class="file-card__meta">${escapeHtml(file.media_role)} · ${formatBytes(file.file_size)}</div>
                  <div style="display:flex;gap:0.4rem;margin-top:0.25rem;">
                    ${
                      file.signed_url
                        ? `<a href="${escapeHtml(file.signed_url)}" target="_blank" rel="noopener noreferrer" class="admin-btn admin-btn--secondary admin-btn--sm" style="flex:1;text-decoration:none;">Ver</a>`
                        : ''
                    }
                    <button type="button" class="admin-btn admin-btn--danger admin-btn--sm" data-delete-file="${escapeHtml(file.id)}" aria-label="Eliminar archivo">
                      ${lucide.trash}
                    </button>
                  </div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  };

  const renderEditor = () => {
    const dayOptions = Array.from({ length: 31 }, (_, i) => {
      const n = i + 1;
      return `<option value="${n}" ${n === formState.dayNumber ? 'selected' : ''}>Día ${n} — ${n} de diciembre de 2026</option>`;
    }).join('');

    const typeOptions = Object.entries(CONTENT_TYPE_LABELS)
      .map(
        ([k, label]) =>
          `<option value="${k}" ${k === formState.contentType ? 'selected' : ''}>${label}</option>`
      )
      .join('');

    container.innerHTML = `
      <div class="admin-page-header">
        <div>
          <h1 class="admin-page-title">${initialSurprise ? `Editar Día ${formState.dayNumber}` : `Crear sorpresa — Día ${formState.dayNumber}`}</h1>
          <p class="admin-page-subtitle">La publicación es independiente del desbloqueo automático a las 00:00 (America/Bogota).</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:0.6rem;">
          <button type="button" id="ed-preview-btn" class="admin-btn admin-btn--secondary">
            ${lucide.eye}
            <span>Vista previa</span>
          </button>
          ${
            initialSurprise
              ? `<button type="button" id="ed-delete-btn" class="admin-btn admin-btn--danger">${lucide.trash}<span>Eliminar</span></button>`
              : ''
          }
        </div>
      </div>

      <form id="surprise-editor-form" style="display:flex;flex-direction:column;gap:1.2rem;" novalidate>
        <div id="editor-validation-alert" class="admin-alert admin-alert--error" role="alert" hidden></div>

        <!-- Información general -->
        <section class="editor-section">
          <h2 class="editor-section__heading">Información general</h2>
          <div class="editor-grid">
            <div class="admin-field">
              <label for="ed-day-select" class="admin-label">Día del calendario (1–31)</label>
              <select id="ed-day-select" class="admin-select">${dayOptions}</select>
            </div>

            <div class="admin-field">
              <label for="ed-unlock-at" class="admin-label">Fecha y hora de desbloqueo (Colombia)</label>
              <input id="ed-unlock-at" type="datetime-local" class="admin-input" value="${escapeHtml(formState.unlockLocal)}" />
            </div>

            <div class="admin-field">
              <label for="ed-content-type" class="admin-label">Tipo de contenido</label>
              <select id="ed-content-type" class="admin-select">${typeOptions}</select>
            </div>

            <div class="admin-field">
              <label for="ed-status" class="admin-label">Estado de publicación</label>
              <select id="ed-status" class="admin-select">
                <option value="draft" ${formState.status === 'draft' ? 'selected' : ''}>Borrador</option>
                <option value="scheduled" ${formState.status === 'scheduled' ? 'selected' : ''}>Programado</option>
                <option value="published" ${formState.status === 'published' ? 'selected' : ''}>Publicado</option>
              </select>
            </div>

            <div class="admin-field editor-grid__full">
              <label for="ed-title" class="admin-label">Título de la sorpresa *</label>
              <input id="ed-title" type="text" class="admin-input" required placeholder="Ej: Una razón más para sonreír contigo" value="${escapeHtml(formState.title)}" />
            </div>

            <div class="admin-field editor-grid__full">
              <label for="ed-subtitle" class="admin-label">Subtítulo (opcional)</label>
              <input id="ed-subtitle" type="text" class="admin-input" placeholder="Pequeño subtítulo o contexto" value="${escapeHtml(formState.subtitle)}" />
            </div>

            <div class="admin-field editor-grid__full">
              <label for="ed-description" class="admin-label">Descripción o dedicatoria</label>
              <textarea id="ed-description" class="admin-textarea" placeholder="Escribe una dedicatoria especial...">${escapeHtml(formState.description)}</textarea>
            </div>
          </div>
        </section>

        <!-- Campos dinámicos según el tipo -->
        <section class="editor-section">
          <h2 class="editor-section__heading">Detalles de ${CONTENT_TYPE_LABELS[formState.contentType]}</h2>
          <div class="editor-grid" id="dynamic-type-fields">
            ${renderDynamicTypeFields()}
          </div>
        </section>

        ${
          formState.contentType !== 'video'
            ? `
              <!-- Enlace externo / video por link (disponible en cualquier día) -->
              <section class="editor-section">
                <h2 class="editor-section__heading">Enlace de video o link externo (opcional)</h2>
                <div class="editor-grid">
                  ${renderExternalLinkFields({ isPrimaryVideo: false })}
                </div>
              </section>
            `
            : ''
        }

        <!-- Archivos adjuntos privados (Supabase Storage) -->
        <section class="editor-section">
          <h2 class="editor-section__heading">Archivos adjuntos privados (opcional)</h2>

          <div class="editor-grid">
            <div class="admin-field">
              <label for="ed-media-role" class="admin-label">Rol del archivo a subir</label>
              <select id="ed-media-role" class="admin-select">
                <option value="primary">Archivo principal</option>
                <option value="cover">Imagen de portada</option>
                <option value="gallery_item">Fotografía de galería</option>
                <option value="attachment_image">Fotografía opcional</option>
                <option value="pdf_document">Documento PDF</option>
                <option value="extra">Recurso adicional</option>
              </select>
            </div>
          </div>

          <div class="dropzone" id="file-dropzone" tabindex="0" role="button" aria-label="Seleccionar o arrastrar archivos">
            ${lucide.upload}
            <strong>Arrastra y suelta tus archivos aquí o haz clic para seleccionarlos</strong>
            <span style="font-size:0.8rem;color:var(--negro-calido-62);">
              JPG, PNG, WEBP, GIF (máx. 15 MB) · MP4, WEBM, MOV (máx. 100 MB) · MP3, WAV, M4A, OGG (máx. 35 MB) · PDF (máx. 25 MB)
            </span>
            <input id="file-input-hidden" type="file" multiple hidden accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,.mov,.mp3,.wav,.m4a,.ogg,.pdf" />
          </div>

          <div id="upload-progress-wrap" hidden style="display:flex;flex-direction:column;gap:0.35rem;">
            <span id="upload-progress-label" style="font-size:0.82rem;color:var(--color-verde-noche);">Subiendo...</span>
            <div class="upload-progress"><div id="upload-progress-bar" class="upload-progress__bar" style="width:0%;"></div></div>
          </div>

          <div id="upload-error-box" class="admin-alert admin-alert--error" hidden></div>

          <div id="uploaded-files-container">
            ${renderFilesGrid()}
          </div>
        </section>

        <!-- Barra inferior de guardado -->
        <div class="admin-panel" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem;">
          <label style="display:inline-flex;align-items:center;gap:0.5rem;font-size:0.86rem;cursor:pointer;">
            <input type="checkbox" id="ed-autosave-toggle" ${formState.autosaveEnabled ? 'checked' : ''} />
            <span>Autoguardado opcional de borradores</span>
          </label>

          <div style="display:flex;flex-wrap:wrap;gap:0.65rem;">
            <button type="button" id="ed-save-draft-btn" class="admin-btn admin-btn--secondary">
              ${lucide.save}
              <span>Guardar borrador</span>
            </button>
            <button type="submit" id="ed-save-main-btn" class="admin-btn admin-btn--primary">
              ${lucide.check}
              <span>Guardar sorpresa</span>
            </button>
          </div>
        </div>
      </form>
    `;

    bindEditorEvents();
  };

  const syncFormStateFromDom = () => {
    const titleEl = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-title'));
    const subEl = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-subtitle'));
    const descEl = /** @type {HTMLTextAreaElement | null} */ (container.querySelector('#ed-description'));
    const statusEl = /** @type {HTMLSelectElement | null} */ (container.querySelector('#ed-status'));
    const unlockEl = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-unlock-at'));
    const videoUrlEl = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-video-url'));
    const videoLabelEl = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-video-link-label'));

    if (titleEl) formState.title = titleEl.value;
    if (subEl) formState.subtitle = subEl.value;
    if (descEl) formState.description = descEl.value;
    if (statusEl) formState.status = statusEl.value;
    if (unlockEl) formState.unlockLocal = unlockEl.value;
    if (videoUrlEl) formState.contentData.videoUrl = videoUrlEl.value.trim();
    if (videoLabelEl) formState.contentData.videoLinkLabel = videoLabelEl.value.trim();

    if (formState.contentType === 'letter') {
      const bodyEl = /** @type {HTMLTextAreaElement | null} */ (container.querySelector('#ed-letter-body'));
      const sigEl = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-letter-signature'));
      formState.contentData.letterBody = bodyEl?.value || '';
      formState.contentData.signature = sigEl?.value || '';
    } else if (formState.contentType === 'coupon') {
      const prevCoupons = Array.isArray(formState.contentData.coupons)
        ? formState.contentData.coupons
        : buildInitialCoupons(formState.contentData);
      const t1 = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-coupon-1-title'));
      const d1 = /** @type {HTMLTextAreaElement | null} */ (container.querySelector('#ed-coupon-1-desc'));
      const t2 = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-coupon-2-title'));
      const d2 = /** @type {HTMLTextAreaElement | null} */ (container.querySelector('#ed-coupon-2-desc'));
      const redEl = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-coupon-redemption'));

      const updatedCoupons = [
        {
          id: 'coupon_1',
          title: t1?.value.trim() || '',
          description: d1?.value.trim() || '',
          fileId: prevCoupons[0]?.fileId || null,
        },
        {
          id: 'coupon_2',
          title: t2?.value.trim() || '',
          description: d2?.value.trim() || '',
          fileId: prevCoupons[1]?.fileId || null,
        },
      ];
      formState.contentData.coupons = updatedCoupons;
      formState.contentData.options = updatedCoupons.map((c) => c.title).filter(Boolean);
      formState.contentData.redemptionNote = redEl?.value.trim() || '';
    } else if (formState.contentType === 'special') {
      const styleEl = /** @type {HTMLSelectElement | null} */ (container.querySelector('#ed-special-style'));
      const bodyEl = /** @type {HTMLTextAreaElement | null} */ (container.querySelector('#ed-letter-body'));
      const sigEl = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-letter-signature'));
      const incCouponsEl = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-special-include-coupons'));

      formState.contentData.highlightStyle = styleEl?.value || 'edition';
      formState.contentData.letterBody = bodyEl?.value || '';
      formState.contentData.signature = sigEl?.value || '';
      formState.contentData.includeCoupons = Boolean(incCouponsEl?.checked);

      if (formState.contentData.includeCoupons) {
        const prevCoupons = Array.isArray(formState.contentData.coupons)
          ? formState.contentData.coupons
          : buildInitialCoupons(formState.contentData);
        const t1 = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-coupon-1-title'));
        const d1 = /** @type {HTMLTextAreaElement | null} */ (container.querySelector('#ed-coupon-1-desc'));
        const t2 = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-coupon-2-title'));
        const d2 = /** @type {HTMLTextAreaElement | null} */ (container.querySelector('#ed-coupon-2-desc'));
        const redEl = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-coupon-redemption'));

        const updatedCoupons = [
          {
            id: 'coupon_1',
            title: t1?.value.trim() || '',
            description: d1?.value.trim() || '',
            fileId: prevCoupons[0]?.fileId || null,
          },
          {
            id: 'coupon_2',
            title: t2?.value.trim() || '',
            description: d2?.value.trim() || '',
            fileId: prevCoupons[1]?.fileId || null,
          },
        ];
        formState.contentData.coupons = updatedCoupons;
        formState.contentData.options = updatedCoupons.map((c) => c.title).filter(Boolean);
        formState.contentData.redemptionNote = redEl?.value.trim() || '';
      }
    }
  };

  const persistSurprise = async (overrideStatus = null, silentAutosave = false) => {
    syncFormStateFromDom();
    const alertBox = /** @type {HTMLElement | null} */ (container.querySelector('#editor-validation-alert'));

    if (!formState.title.trim()) {
      if (!silentAutosave && alertBox) {
        alertBox.innerHTML = `<span>${lucide.alert}</span><span>El título de la sorpresa es obligatorio antes de guardar.</span>`;
        alertBox.hidden = false;
      }
      return false;
    }

    const rawVideoUrl = typeof formState.contentData.videoUrl === 'string'
      ? formState.contentData.videoUrl.trim()
      : '';
    const linkCheck = normalizeExternalUrl(rawVideoUrl);
    if (!linkCheck.valid) {
      if (!silentAutosave && alertBox) {
        alertBox.innerHTML = `<span>${lucide.alert}</span><span>${escapeHtml(linkCheck.error || 'El enlace ingresado no es válido.')}</span>`;
        alertBox.hidden = false;
      }
      return false;
    }

    const contentDataToSave = { ...formState.contentData };
    if (linkCheck.url) {
      contentDataToSave.videoUrl = linkCheck.url;
      formState.contentData.videoUrl = linkCheck.url;
    } else {
      delete contentDataToSave.videoUrl;
      delete formState.contentData.videoUrl;
    }
    if (typeof contentDataToSave.videoLinkLabel === 'string' && contentDataToSave.videoLinkLabel.trim()) {
      contentDataToSave.videoLinkLabel = contentDataToSave.videoLinkLabel.trim();
    } else {
      delete contentDataToSave.videoLinkLabel;
      delete formState.contentData.videoLinkLabel;
    }

    if (alertBox) alertBox.hidden = true;

    const unlockIso = formState.unlockLocal
      ? `${formState.unlockLocal}:00-05:00`
      : `2026-12-${String(formState.dayNumber).padStart(2, '0')}T00:00:00-05:00`;

    const res = await adminFetchJson(`/api/admin/surprises/${formState.dayNumber}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: formState.title.trim(),
        subtitle: formState.subtitle.trim() || null,
        description: formState.description.trim() || null,
        content_type: formState.contentType,
        content_data: contentDataToSave,
        status: overrideStatus || formState.status,
        unlock_at: unlockIso,
      }),
    });

    if (!res.ok) {
      if (!silentAutosave && alertBox) {
        alertBox.innerHTML = `<span>${lucide.alert}</span><span>${escapeHtml(res.data.error || 'No se pudo guardar la sorpresa.')}</span>`;
        alertBox.hidden = false;
      }
      return false;
    }

    if (overrideStatus) {
      formState.status = overrideStatus;
    }
    if (Array.isArray(res.data?.files)) {
      currentFiles = [...res.data.files];
    }
    showToast(
      silentAutosave
        ? `Borrador del Día ${formState.dayNumber} autoguardado`
        : `Sorpresa del Día ${formState.dayNumber} guardada correctamente`
    );
    if (!silentAutosave && typeof onSaved === 'function') {
      onSaved(res.data);
    }
    return true;
  };

  const handleFilesSelected = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const roleEl = /** @type {HTMLSelectElement | null} */ (container.querySelector('#ed-media-role'));
    const progressWrap = /** @type {HTMLElement | null} */ (container.querySelector('#upload-progress-wrap'));
    const progressLabel = /** @type {HTMLElement | null} */ (container.querySelector('#upload-progress-label'));
    const progressBar = /** @type {HTMLElement | null} */ (container.querySelector('#upload-progress-bar'));
    const errBox = /** @type {HTMLElement | null} */ (container.querySelector('#upload-error-box'));
    const filesContainer = /** @type {HTMLElement | null} */ (container.querySelector('#uploaded-files-container'));

    if (errBox) errBox.hidden = true;
    const mediaRole = roleEl?.value || 'primary';

    for (const file of files) {
      if (progressWrap) progressWrap.hidden = false;
      if (progressLabel) progressLabel.textContent = `Subiendo ${file.name} (0%)...`;
      if (progressBar) progressBar.style.width = '0%';

      const res = await uploadAdminFileWithProgress({
        file,
        dayNumber: formState.dayNumber,
        mediaRole,
        onProgress: (pct) => {
          if (progressLabel) progressLabel.textContent = `Subiendo ${file.name} (${pct}%)...`;
          if (progressBar) progressBar.style.width = `${pct}%`;
        },
      });

      if (!res.ok) {
        if (errBox) {
          errBox.innerHTML = `<span>${lucide.alert}</span><span>${escapeHtml(res.data.error || `Error al subir ${file.name}`)}</span>`;
          errBox.hidden = false;
        }
      } else if (res.data.file) {
        currentFiles.push(res.data.file);
        showToast(`Archivo "${file.name}" subido de forma privada`);
      }
    }

    if (progressWrap) progressWrap.hidden = true;
    if (
      formState.contentType === 'coupon' ||
      (formState.contentType === 'special' && formState.contentData.includeCoupons)
    ) {
      syncFormStateFromDom();
      renderEditor();
      return;
    }
    if (filesContainer) {
      filesContainer.innerHTML = renderFilesGrid();
      bindFileDeleteButtons();
    }
  };

  const bindFileDeleteButtons = () => {
    container.querySelectorAll('[data-delete-file]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const fileId = btn.getAttribute('data-delete-file');
        if (!fileId) return;
        const confirmed = await confirmDialog({
          title: 'Eliminar archivo adjunto',
          message: 'Este archivo se eliminará permanentemente de Supabase Storage.',
          confirmLabel: 'Eliminar archivo',
        });
        if (!confirmed) return;

        const res = await adminFetchJson(`/api/admin/files/${encodeURIComponent(fileId)}`, {
          method: 'DELETE',
        });
        if (res.ok) {
          currentFiles = currentFiles.filter((f) => f.id !== fileId);
          if (Array.isArray(formState.contentData.coupons)) {
            let clearedCoupon = false;
            formState.contentData.coupons = formState.contentData.coupons.map((c) => {
              if (c.fileId === fileId) {
                clearedCoupon = true;
                return { ...c, fileId: null };
              }
              return c;
            });
            if (clearedCoupon && formState.contentType === 'coupon') {
              syncFormStateFromDom();
              renderEditor();
              showToast('Archivo eliminado y desvinculado del cupón');
              return;
            }
          }
          const filesContainer = container.querySelector('#uploaded-files-container');
          if (filesContainer) {
            filesContainer.innerHTML = renderFilesGrid();
            bindFileDeleteButtons();
          }
          showToast('Archivo eliminado correctamente');
        }
      });
    });
  };

  const bindEditorEvents = () => {
    const form = container.querySelector('#surprise-editor-form');
    const daySelect = /** @type {HTMLSelectElement | null} */ (container.querySelector('#ed-day-select'));
    const typeSelect = /** @type {HTMLSelectElement | null} */ (container.querySelector('#ed-content-type'));
    const previewBtn = container.querySelector('#ed-preview-btn');
    const draftBtn = container.querySelector('#ed-save-draft-btn');
    const deleteBtn = container.querySelector('#ed-delete-btn');
    const autosaveToggle = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-autosave-toggle'));
    const dropzone = container.querySelector('#file-dropzone');
    const hiddenInput = /** @type {HTMLInputElement | null} */ (container.querySelector('#file-input-hidden'));

    daySelect?.addEventListener('change', () => {
      const nextDay = Number(daySelect.value);
      if (typeof onDayChange === 'function') onDayChange(nextDay);
    });

    typeSelect?.addEventListener('change', () => {
      syncFormStateFromDom();
      formState.contentType = typeSelect.value;
      renderEditor();
    });

    const videoUrlInput = /** @type {HTMLInputElement | null} */ (container.querySelector('#ed-video-url'));
    const videoUrlStatus = /** @type {HTMLElement | null} */ (container.querySelector('#ed-video-url-status'));
    const videoTestLink = /** @type {HTMLAnchorElement | null} */ (container.querySelector('#ed-video-test-link'));
    videoUrlInput?.addEventListener('input', () => {
      const meta = getVideoLinkStatusMeta(videoUrlInput.value);
      if (videoUrlStatus) {
        videoUrlStatus.textContent = meta.text;
        videoUrlStatus.hidden = !meta.text;
        videoUrlStatus.classList.toggle('editor-link-status--ok', meta.tone === 'ok');
        videoUrlStatus.classList.toggle('editor-link-status--error', meta.tone === 'error');
      }
      if (videoTestLink) {
        if (meta.validUrl) {
          videoTestLink.href = meta.validUrl;
          videoTestLink.hidden = false;
        } else {
          videoTestLink.href = '#';
          videoTestLink.hidden = true;
        }
      }
    });

    previewBtn?.addEventListener('click', async () => {
      syncFormStateFromDom();

      // Si no hay archivos en memoria o queremos asegurar URLs firmadas frescas, consultamos el estado actual
      let filesForPreview = [...currentFiles];
      try {
        const checkRes = await adminFetchJson(`/api/admin/surprises/${formState.dayNumber}`);
        if (checkRes.ok && Array.isArray(checkRes.data?.files) && checkRes.data.files.length > 0) {
          filesForPreview = checkRes.data.files;
          currentFiles = [...checkRes.data.files];
        }
      } catch {
        // En caso de fallo de red, usamos currentFiles local
      }

      openSurprisePreviewModal({
        dayNumber: formState.dayNumber,
        title: formState.title,
        subtitle: formState.subtitle,
        description: formState.description,
        contentType: formState.contentType,
        contentData: formState.contentData,
        files: filesForPreview,
      });
    });

    draftBtn?.addEventListener('click', () => {
      void persistSurprise('draft', false);
    });

    deleteBtn?.addEventListener('click', async () => {
      const confirmed = await confirmDialog({
        title: `Eliminar sorpresa del Día ${formState.dayNumber}`,
        message: 'Se borrarán tanto el contenido como los archivos privados asociados a este día.',
        confirmLabel: 'Sí, eliminar sorpresa',
      });
      if (!confirmed) return;

      const res = await adminFetchJson(`/api/admin/surprises/${formState.dayNumber}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        showToast(`Sorpresa del Día ${formState.dayNumber} eliminada`);
        if (typeof onDeleted === 'function') onDeleted(formState.dayNumber);
      }
    });

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      void persistSurprise(null, false);
    });

    autosaveToggle?.addEventListener('change', () => {
      formState.autosaveEnabled = autosaveToggle.checked;
    });

    form?.addEventListener('input', () => {
      if (!formState.autosaveEnabled) return;
      if (autosaveTimer) clearTimeout(autosaveTimer);
      autosaveTimer = setTimeout(() => {
        void persistSurprise('draft', true);
      }, 2200);
    });

    dropzone?.addEventListener('click', () => hiddenInput?.click());
    dropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dropzone--active');
    });
    dropzone?.addEventListener('dragleave', () => {
      dropzone.classList.remove('dropzone--active');
    });
    dropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dropzone--active');
      const dt = /** @type {DragEvent} */ (e).dataTransfer;
      if (dt?.files) void handleFilesSelected(dt.files);
    });
    hiddenInput?.addEventListener('change', () => {
      if (hiddenInput.files) {
        void handleFilesSelected(hiddenInput.files);
        hiddenInput.value = '';
      }
    });

    // Toggle opcional de cupones dentro de Sorpresa Especial (días 24, 25, 31)
    container.querySelector('#ed-special-include-coupons')?.addEventListener('change', () => {
      syncFormStateFromDom();
      renderEditor();
    });

    // Eventos específicos del editor de 2 cupones exclusivos
    container.querySelectorAll('[data-coupon-upload-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const couponId = btn.getAttribute('data-coupon-upload-btn');
        const input = /** @type {HTMLInputElement | null} */ (
          container.querySelector(`[data-coupon-file-input="${couponId}"]`)
        );
        input?.click();
      });
    });

    container.querySelectorAll('[data-coupon-file-input]').forEach((inputEl) => {
      inputEl.addEventListener('change', async () => {
        const input = /** @type {HTMLInputElement} */ (inputEl);
        const couponId = input.getAttribute('data-coupon-file-input');
        const file = input.files?.[0];
        if (!file || !couponId) return;

        syncFormStateFromDom();
        const statusEl = /** @type {HTMLElement | null} */ (
          container.querySelector(`[data-coupon-upload-status="${couponId}"]`)
        );
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = `Subiendo ${file.name} (0%)...`;
        }

        const isPdf =
          file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        const res = await uploadAdminFileWithProgress({
          file,
          dayNumber: formState.dayNumber,
          mediaRole: isPdf ? 'pdf_document' : 'primary',
          onProgress: (pct) => {
            if (statusEl) statusEl.textContent = `Subiendo ${file.name} (${pct}%)...`;
          },
        });

        input.value = '';

        if (!res.ok || !res.data?.file) {
          if (statusEl) {
            statusEl.textContent = res.data?.error || 'Error subiendo el archivo del cupón.';
          }
          return;
        }

        const uploaded = res.data.file;
        currentFiles.push(uploaded);
        formState.contentData.coupons = (formState.contentData.coupons || []).map((c) =>
          c.id === couponId ? { ...c, fileId: uploaded.id } : c
        );
        showToast(`Archivo asignado al ${couponId === 'coupon_1' ? 'Cupón 1' : 'Cupón 2'} — recuerda guardar`);
        renderEditor();
      });
    });

    container.querySelectorAll('[data-coupon-file-select]').forEach((selectEl) => {
      selectEl.addEventListener('change', () => {
        const sel = /** @type {HTMLSelectElement} */ (selectEl);
        const couponId = sel.getAttribute('data-coupon-file-select');
        const chosenFileId = sel.value || null;
        syncFormStateFromDom();
        formState.contentData.coupons = (formState.contentData.coupons || []).map((c) =>
          c.id === couponId ? { ...c, fileId: chosenFileId } : c
        );
        renderEditor();
      });
    });

    container.querySelectorAll('[data-coupon-clear-file]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const couponId = btn.getAttribute('data-coupon-clear-file');
        syncFormStateFromDom();
        formState.contentData.coupons = (formState.contentData.coupons || []).map((c) =>
          c.id === couponId ? { ...c, fileId: null } : c
        );
        renderEditor();
      });
    });

    container.querySelector('#ed-reset-coupon-choice')?.addEventListener('click', async () => {
      const confirmed = await confirmDialog({
        title: `Reiniciar elección de cupón del Día ${formState.dayNumber}`,
        message: 'Esto desbloqueará ambos cupones nuevamente para que María pueda volver a elegir uno.',
        confirmLabel: 'Sí, reiniciar elección',
      });
      if (!confirmed) return;

      const resetRes = await adminFetchJson(
        `/api/admin/surprises/${formState.dayNumber}/reset-coupon`,
        { method: 'POST' }
      );
      if (resetRes.ok) {
        delete formState.contentData.selectedCouponId;
        delete formState.contentData.selectedAt;
        showToast('Elección de cupón reiniciada correctamente');
        renderEditor();
      }
    });

    bindFileDeleteButtons();
  };

  renderEditor();

  return () => {
    if (autosaveTimer) clearTimeout(autosaveTimer);
  };
}
