import { escapeHtml } from '../adminApi.js';
import { lucide } from '../lucideIcons.js';
import { renderMediaLinkHtml } from '../../utils/mediaLinkHelper.js';

/**
 * Vista previa fiel al diseño público de María (sin publicar ni desbloquear).
 */
export function openSurprisePreviewModal({
  dayNumber,
  title,
  subtitle,
  description,
  contentType,
  contentData = {},
  files = [],
}) {
  const existing = document.getElementById('admin-preview-modal-root');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'admin-preview-modal-root';
  overlay.className = 'admin-modal-backdrop';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  const isSpecialDark =
    contentType === 'special' &&
    (contentData.highlightStyle === 'night' ||
      (contentData.highlightStyle === 'edition' && (dayNumber === 25 || dayNumber === 31)));

  const letterText =
    (contentType === 'letter' || contentType === 'special') && contentData.letterBody
      ? String(contentData.letterBody).trim()
      : '';
  const descText = String(description || '').trim();
  const bodyText = letterText || descText;
  const introDedication =
    letterText && descText && descText !== letterText
      ? `<p style="font-size:0.95rem;font-style:italic;opacity:0.86;margin-bottom:0.95rem;white-space:pre-line;">${escapeHtml(descText)}</p>`
      : '';

  const paragraphsHtml = bodyText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="font-size:1rem;line-height:1.75;margin-bottom:0.85rem;white-space:pre-line;">${escapeHtml(p)}</p>`
    )
    .join('');

  const supportsCoupons =
    contentType === 'coupon' ||
    (contentType === 'special' && contentData.includeCoupons !== false);
  const rawCoupons =
    supportsCoupons && Array.isArray(contentData.coupons)
      ? contentData.coupons.filter((c) => c && c.title && c.title.trim())
      : [];
  const couponFileIds = new Set(rawCoupons.map((c) => c.fileId).filter(Boolean));
  const fileById = new Map((files || []).map((f) => [f.id, f]));
  const generalFiles = (files || []).filter((f) => !couponFileIds.has(f.id));

  let simulatedSelectedId = contentData.selectedCouponId || null;

  const renderSingleMediaFile = (file) => {
    const url = file.signed_url || file.previewUrl || file.url || '';
    if (!url) return '';
    const displayName = file.file_name || file.original_filename || file.caption || file.name || 'archivo';
    const downloadUrl =
      file.download_url ||
      file.downloadUrl ||
      `${url}${url.includes('?') ? '&' : '?'}download=${encodeURIComponent(displayName)}`;
    const fileType = (file.file_type || file.mime_type || file.mimeType || file.type || '').toLowerCase();
    const fileName = displayName.toLowerCase();
    const isPdf = fileType === 'application/pdf' || fileName.endsWith('.pdf') || url.toLowerCase().includes('.pdf');

    if (fileType.startsWith('image/')) {
      return `
        <figure style="margin:0.85rem 0;border-radius:12px;overflow:hidden;border:1px solid var(--oro-champan-55);box-shadow:0 8px 24px rgba(41,39,36,0.12);background:rgba(243,235,221,0.5);">
          <img src="${escapeHtml(url)}" alt="${escapeHtml(displayName)}" style="width:100%;max-height:420px;object-fit:cover;display:block;" />
          <figcaption style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;padding:0.55rem 0.85rem;font-size:0.82rem;color:var(--color-verde-noche);">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(displayName)}</span>
            <a href="${escapeHtml(downloadUrl)}" target="_blank" rel="noopener noreferrer" class="admin-btn admin-btn--secondary admin-btn--sm" style="text-decoration:none;flex-shrink:0;">
              ${lucide.download}<span>Descargar</span>
            </a>
          </figcaption>
        </figure>
      `;
    }
    if (fileType.startsWith('video/')) {
      return `
        <div style="margin:0.85rem 0;border-radius:12px;overflow:hidden;border:1px solid var(--oro-champan-55);box-shadow:0 8px 24px rgba(41,39,36,0.12);">
          <video controls playsinline style="width:100%;display:block;max-height:420px;"><source src="${escapeHtml(url)}" type="${escapeHtml(fileType || 'video/mp4')}" /></video>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;padding:0.55rem 0.85rem;background:rgba(243,235,221,0.65);font-size:0.82rem;color:var(--color-verde-noche);">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(displayName)}</span>
            <a href="${escapeHtml(downloadUrl)}" target="_blank" rel="noopener noreferrer" class="admin-btn admin-btn--secondary admin-btn--sm" style="text-decoration:none;flex-shrink:0;">
              ${lucide.download}<span>Descargar video</span>
            </a>
          </div>
        </div>
      `;
    }
    if (fileType.startsWith('audio/')) {
      return `
        <div style="margin:0.85rem 0;padding:0.9rem;border-radius:12px;background:rgba(38,59,50,0.08);border:1px solid rgba(38,59,50,0.22);display:flex;flex-direction:column;gap:0.65rem;">
          <audio controls style="width:100%;"><source src="${escapeHtml(url)}" type="${escapeHtml(fileType || 'audio/mpeg')}" /></audio>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;font-size:0.82rem;">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(displayName)}</span>
            <a href="${escapeHtml(downloadUrl)}" target="_blank" rel="noopener noreferrer" class="admin-btn admin-btn--secondary admin-btn--sm" style="text-decoration:none;flex-shrink:0;">
              ${lucide.download}<span>Descargar audio</span>
            </a>
          </div>
        </div>
      `;
    }
    if (isPdf) {
      return `
        <div class="surprise-modal__pdf-container" style="margin:1rem 0;display:flex;flex-direction:column;gap:0.75rem;width:100%;">
          <div style="width:100%;height:400px;border-radius:12px;overflow:hidden;border:1px solid var(--oro-champan-55);background:#FAF7F2;box-shadow:0 6px 20px rgba(41,39,36,0.08);">
            <iframe src="${escapeHtml(url)}#toolbar=1&navpanes=0" title="${escapeHtml(displayName)}" style="width:100%;height:100%;border:none;display:block;"></iframe>
          </div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.6rem;padding:0.75rem 1rem;background:rgba(243,235,221,0.65);border-radius:10px;border:1px solid var(--oro-champan-55);">
            <div style="display:flex;align-items:center;gap:0.5rem;color:var(--color-verde-noche);font-size:0.9rem;font-weight:500;">
              ${lucide.fileText}
              <span>${escapeHtml(displayName)}</span>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:0.5rem;">
              <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="admin-btn admin-btn--secondary admin-btn--sm" style="display:inline-flex;align-items:center;gap:0.4rem;text-decoration:none;">
                ${lucide.externalLink}
                <span>Abrir completo</span>
              </a>
              <a href="${escapeHtml(downloadUrl)}" target="_blank" rel="noopener noreferrer" class="admin-btn admin-btn--primary admin-btn--sm" style="display:inline-flex;align-items:center;gap:0.4rem;text-decoration:none;">
                ${lucide.download}
                <span>Descargar PDF</span>
              </a>
            </div>
          </div>
        </div>
      `;
    }
    return '';
  };

  const mediaLinkHtml = contentData?.videoUrl
    ? renderMediaLinkHtml({
        url: contentData.videoUrl,
        label: contentData.videoLinkLabel,
        title: title || `Sorpresa del Día ${dayNumber}`,
      })
    : '';

  const mediaHtml = generalFiles.map(renderSingleMediaFile).join('');

  const renderCouponPreviewSection = () => {
    const couponNote =
      supportsCoupons && contentData.redemptionNote
        ? `<p style="font-size:0.86rem;font-style:italic;opacity:0.8;margin-top:0.5rem;">${escapeHtml(contentData.redemptionNote)}</p>`
        : '';

    if (supportsCoupons && rawCoupons.length > 0) {
      const selectedCoupon = rawCoupons.find((c) => c.id === simulatedSelectedId);
      const selectedFile = selectedCoupon?.fileId ? fileById.get(selectedCoupon.fileId) : null;

      return `
        <div style="margin-top:0.9rem;display:flex;flex-direction:column;gap:0.85rem;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;font-size:0.84rem;color:var(--color-verde-noche);">
            <span>${simulatedSelectedId ? 'Simulación activa: cupón elegido y el otro bloqueado' : 'Elige solo 1 cupón para simular la experiencia de María:'}</span>
            ${
              simulatedSelectedId
                ? `<button type="button" id="preview-reset-sim" class="admin-btn admin-btn--secondary admin-btn--sm">Reiniciar simulación</button>`
                : ''
            }
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0.8rem;">
            ${rawCoupons
              .map((c, idx) => {
                const isSelected = simulatedSelectedId === c.id;
                const isLocked = Boolean(simulatedSelectedId && !isSelected);
                const f = c.fileId ? fileById.get(c.fileId) : null;
                return `
                  <div style="padding:1rem;border-radius:12px;border:1.5px solid ${isSelected ? 'var(--color-borgona)' : 'var(--oro-champan-85)'};background:${isLocked ? 'rgba(41,39,36,0.06)' : 'rgba(243,235,221,0.85)'};opacity:${isLocked ? '0.58' : '1'};display:flex;flex-direction:column;gap:0.55rem;justify-content:space-between;">
                    <div>
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.4rem;margin-bottom:0.35rem;">
                        <span style="font-family:var(--font-serif);font-style:italic;color:var(--color-borgona);font-size:0.95rem;">Opción ${idx + 1}</span>
                        ${
                          isSelected
                            ? `<span class="status-pill status-pill--published">Elegido</span>`
                            : isLocked
                              ? `<span class="status-pill status-pill--draft">${lucide.lock} Bloqueado</span>`
                              : ''
                        }
                      </div>
                      <h3 style="font-family:var(--font-serif);font-size:1.12rem;color:var(--color-negro-calido);margin-bottom:0.3rem;">${escapeHtml(c.title)}</h3>
                      ${c.description ? `<p style="font-size:0.88rem;line-height:1.5;opacity:0.85;margin-bottom:0.4rem;">${escapeHtml(c.description)}</p>` : ''}
                      <span style="font-size:0.78rem;opacity:0.75;">${f ? `Incluye archivo: ${escapeHtml(f.file_name)}` : 'Sin archivo adjunto'}</span>
                    </div>
                    ${
                      !simulatedSelectedId
                        ? `<button type="button" class="admin-btn admin-btn--primary admin-btn--sm" data-preview-pick-coupon="${c.id}">Elegir este cupón</button>`
                        : isLocked
                          ? `<div style="font-size:0.8rem;opacity:0.75;display:inline-flex;align-items:center;gap:0.35rem;">${lucide.lock}<span>Bloqueado al elegir la otra opción</span></div>`
                          : `<div style="font-size:0.82rem;color:var(--color-borgona);font-weight:600;">✓ Listo para redimir abajo</div>`
                    }
                  </div>
                `;
              })
              .join('')}
          </div>

          ${selectedFile ? renderSingleMediaFile(selectedFile) : ''}
          ${couponNote}
        </div>
      `;
    }

    if (contentType === 'coupon' && Array.isArray(contentData.options)) {
      return `<div style="display:grid;gap:0.55rem;margin-top:0.85rem;">
          ${contentData.options
            .map(
              (opt) =>
                `<div style="padding:0.7rem 1rem;border-radius:8px;border:1px solid var(--oro-champan-85);background:rgba(243,235,221,0.75);font-weight:500;color:var(--color-negro-calido);">${escapeHtml(opt)}</div>`
            )
            .join('')}
          ${couponNote}
        </div>`;
    }
    return '';
  };

  const signatureHtml =
    (contentType === 'letter' || contentType === 'special') && contentData.signature
      ? `<p style="font-family:var(--font-script);font-size:2.1rem;color:${isSpecialDark ? '#C6A46F' : 'var(--color-borgona)'};text-align:right;margin-top:1rem;">${escapeHtml(contentData.signature)}</p>`
      : '';

  const renderModalMarkup = () => {
    const isMobileSim = overlay.querySelector('#preview-card-frame')?.classList.contains('admin-modal--mobile-sim');
    overlay.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:center;gap:0.85rem;width:100%;max-height:94vh;">
        <div style="display:flex;align-items:center;gap:0.6rem;background:rgba(41,39,36,0.9);padding:0.45rem 0.9rem;border-radius:999px;border:1px solid var(--oro-champan-85);color:var(--color-marfil);font-size:0.82rem;">
          <span>Vista previa para María (sin publicar)</span>
          <button type="button" id="preview-mode-desktop" class="admin-btn admin-btn--sm ${isMobileSim ? 'admin-btn--secondary' : 'admin-btn--primary'}">Escritorio</button>
          <button type="button" id="preview-mode-mobile" class="admin-btn admin-btn--sm ${isMobileSim ? 'admin-btn--primary' : 'admin-btn--secondary'}">Móvil</button>
          <button type="button" id="preview-close-top" class="admin-btn admin-btn--sm admin-btn--secondary" aria-label="Cerrar vista previa">${lucide.x}</button>
        </div>

        <article
          id="preview-card-frame"
          class="admin-modal ${isSpecialDark ? '' : 'ivory-paper-surface'} ${isMobileSim ? 'admin-modal--mobile-sim' : ''}"
          style="${isSpecialDark ? 'background:linear-gradient(155deg,#263B32,#292724);color:#F3EBDD;' : ''}"
        >
          <div style="display:flex;align-items:center;justify-content:space-between;gap:0.8rem;margin-bottom:1.25rem;">
            <span style="padding:0.35rem 1rem;background:var(--color-borgona);color:var(--color-marfil);font-family:var(--font-serif);font-style:italic;border-radius:4px;">Día ${escapeHtml(dayNumber)}</span>
            <span style="font-size:0.84rem;opacity:0.72;">${escapeHtml(dayNumber)} de diciembre de 2026</span>
          </div>

          <h2 style="font-family:var(--font-serif);font-style:italic;font-size:clamp(1.55rem,3vw,2.1rem);color:${isSpecialDark ? '#C6A46F' : 'var(--color-borgona)'};margin-bottom:0.45rem;">
            ${escapeHtml(title || `Sorpresa del Día ${dayNumber}`)}
          </h2>
          ${
            subtitle
              ? `<p style="font-size:0.95rem;color:${isSpecialDark ? '#F3EBDD' : 'var(--color-verde-noche)'};margin-bottom:1rem;opacity:0.9;">${escapeHtml(subtitle)}</p>`
              : ''
          }

          ${introDedication}
          <div>${paragraphsHtml || (rawCoupons.length > 0 || mediaLinkHtml ? '' : '<p style="opacity:0.68;font-style:italic;">Agrega un texto o dedicatoria para visualizarlo aquí.</p>')}</div>
          ${renderCouponPreviewSection()}
          ${mediaLinkHtml}
          ${mediaHtml}
          ${signatureHtml}
        </article>
      </div>
    `;

    const frame = overlay.querySelector('#preview-card-frame');
    overlay.querySelector('#preview-close-top')?.addEventListener('click', close);
    overlay.querySelector('#preview-mode-desktop')?.addEventListener('click', () => {
      frame?.classList.remove('admin-modal--mobile-sim');
    });
    overlay.querySelector('#preview-mode-mobile')?.addEventListener('click', () => {
      frame?.classList.add('admin-modal--mobile-sim');
    });
    overlay.querySelectorAll('[data-preview-pick-coupon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        simulatedSelectedId = btn.getAttribute('data-preview-pick-coupon');
        renderModalMarkup();
      });
    });
    overlay.querySelector('#preview-reset-sim')?.addEventListener('click', () => {
      simulatedSelectedId = null;
      renderModalMarkup();
    });
  };

  const close = () => {
    overlay.remove();
    window.removeEventListener('keydown', onEsc);
  };
  const onEsc = (e) => {
    if (e.key === 'Escape') close();
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  window.addEventListener('keydown', onEsc);

  document.body.appendChild(overlay);
  renderModalMarkup();
}
