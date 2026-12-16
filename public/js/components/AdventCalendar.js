import { siteConfig } from '../config/siteConfig.js';
import {
  attachAmbientParticles,
  attachDepthParallax,
  attachScrollReveals,
  runCinematicTransition,
  spawnGoldSparkleBurst,
} from '../motion/MotionEngine.js';
import { renderCalendarDayHtml } from './CalendarDay.js';
import {
  escapeHtml,
  renderCornerVelvetRibbon,
  renderDayThematicIconSvg,
  renderEditorialStarDivider,
  renderPadlockSvg,
  renderPineBoughCorner,
  renderRomanticHeartSvg,
} from './DecorativeElements.js';
import { renderMediaLinkHtml } from '../utils/mediaLinkHelper.js';

const LOCKED_DAY_WHISPER = 'Esta sorpresa todavía está esperando su momento';

/**
 * AdventCalendar — Sección 3: Calendario interactivo de 31 días con ambiente vivo,
 * capas de profundidad, entrada escalonada por IntersectionObserver y respuesta
 * delicada al tocar días futuros bloqueados.
 */
export function mountAdventCalendar(container, { authProvider, calendarProvider }) {
  container.innerHTML = `
    <section class="advent-calendar" aria-labelledby="advent-calendar-heading">
      <header class="advent-calendar__topbar">
        <div class="advent-calendar__topbar-inner">
          <button
            type="button"
            class="advent-calendar__brand"
            id="calendar-home-btn"
            aria-label="Volver a la portada"
          >
            <span class="advent-calendar__monogram">${escapeHtml(siteConfig.couple.monogram)}</span>
            ${renderRomanticHeartSvg({ size: 18, className: 'advent-calendar__brand-heart' })}
          </button>

          <span class="advent-calendar__center-tab">Calendario</span>

          <button
            type="button"
            class="advent-calendar__logout"
            id="calendar-logout-btn"
            aria-label="Cerrar sesión privada"
          >
            ${renderPadlockSvg({ size: 15 })}
            <span>Cerrar sobre</span>
          </button>
        </div>
      </header>

      <div class="advent-calendar__canvas ivory-paper-surface">
        <!-- CAPA 2: Variación sutil de iluminación cálida + luces en los bordes -->
        <div class="motion-layer motion-layer--lighting" aria-hidden="true">
          <div class="ambient-paper-light"></div>
          <div class="corner-warm-glow corner-warm-glow--left"></div>
          <div class="corner-warm-glow corner-warm-glow--right"></div>
        </div>

        <!-- CAPA 3: Polvo luminoso dorado y nieve muy sutil -->
        <div class="motion-layer motion-layer--particles" aria-hidden="true">
          <canvas class="motion-particle-canvas" id="calendar-particles-canvas"></canvas>
        </div>

        <!-- CAPA 4: Ramas de pino con movimiento lento y cinta de terciopelo -->
        ${renderPineBoughCorner('top-left', true)}
        ${renderPineBoughCorner('top-right', true)}
        ${renderCornerVelvetRibbon()}

        <!-- CAPA 5: Encabezado progresivo y cuadrícula de 31 tarjetas -->
        <div class="advent-calendar__container">
          <div class="advent-calendar__header">
            <h1 id="advent-calendar-heading" class="advent-calendar__title">
              ${escapeHtml(siteConfig.calendar.title)}
            </h1>

            <p class="advent-calendar__subtitle">
              <span>${escapeHtml(siteConfig.calendar.subtitle)}</span>
              ${renderRomanticHeartSvg({ size: 20, className: 'advent-calendar__subtitle-heart' })}
            </p>

            ${renderEditorialStarDivider()}

            <div id="calendar-clock-slot"></div>
            <div id="calendar-toast-slot"></div>
          </div>

          <div id="calendar-body-slot" style="width:100%;display:flex;flex-direction:column;align-items:center;"></div>

          <div class="advent-calendar__legend" aria-hidden="true">
            <span class="advent-calendar__legend-item">
              <span class="advent-calendar__swatch advent-calendar__swatch--today"></span>
              <span>Día disponible hoy</span>
            </span>
            <span class="advent-calendar__legend-item">
              <span class="advent-calendar__swatch advent-calendar__swatch--unlocked"></span>
              <span>Días desbloqueados</span>
            </span>
            <span class="advent-calendar__legend-item">
              <span class="advent-calendar__swatch advent-calendar__swatch--locked"></span>
              <span>Próximos días (00:00 COL)</span>
            </span>
          </div>
        </div>
      </div>

      <!-- Mensaje delicado al intentar abrir un día futuro -->
      <div class="locked-whisper-toast" id="locked-whisper-toast" role="status" aria-live="polite">
        <span class="locked-whisper-toast__icon">${renderPadlockSvg({ size: 15 })}</span>
        <span id="locked-whisper-text">${LOCKED_DAY_WHISPER}</span>
      </div>

      <div id="calendar-modal-slot"></div>
    </section>
  `;

  const sectionEl = /** @type {HTMLElement} */ (container.querySelector('.advent-calendar'));
  const canvasEl = /** @type {HTMLCanvasElement} */ (container.querySelector('#calendar-particles-canvas'));
  const homeBtn = container.querySelector('#calendar-home-btn');
  const logoutBtn = container.querySelector('#calendar-logout-btn');
  const clockSlot = /** @type {HTMLElement} */ (container.querySelector('#calendar-clock-slot'));
  const toastSlot = /** @type {HTMLElement} */ (container.querySelector('#calendar-toast-slot'));
  const bodySlot = /** @type {HTMLElement} */ (container.querySelector('#calendar-body-slot'));
  const modalSlot = /** @type {HTMLElement} */ (container.querySelector('#calendar-modal-slot'));
  const whisperToast = /** @type {HTMLElement} */ (container.querySelector('#locked-whisper-toast'));
  const whisperText = /** @type {HTMLElement} */ (container.querySelector('#locked-whisper-text'));

  const cleanupParticles = attachAmbientParticles(canvasEl, { mode: 'calendar' });
  const cleanupParallax = attachDepthParallax(sectionEl);

  let cleanupReveals = () => {};
  let hasInitialGridRendered = false;
  let lastGridSignature = '';
  let lastAnimatedModalKey = '';
  let whisperTimer = null;
  let pendingConfirmCouponId = null;

  const showLockedDayWhisper = (dayNumber) => {
    whisperText.textContent = `${LOCKED_DAY_WHISPER} (${dayNumber} de diciembre)`;
    whisperToast.classList.add('locked-whisper-toast--visible');
    if (whisperTimer) clearTimeout(whisperTimer);
    whisperTimer = setTimeout(() => {
      whisperToast.classList.remove('locked-whisper-toast--visible');
    }, 3200);
  };

  const renderState = (state) => {
    // 1. Píldora horaria America/Bogota
    if (state.clock) {
      const clockText =
        state.clock.calendarPhase === 'before_december'
          ? `Hora oficial en Colombia: ${escapeHtml(state.clock.formattedDateEs)} · El día 1 se desbloquea el 1 de diciembre a las 00:00`
          : state.clock.calendarPhase === 'december_active'
            ? `Diciembre ${escapeHtml(state.clock.day)} de 2026 · Desbloqueo diario a las 00:00 (Colombia)`
            : 'Diciembre de 2026 completado · Los 31 días están desbloqueados para ti';

      clockSlot.innerHTML = `
        <div class="advent-calendar__clock-pill">
          <span class="advent-calendar__live-dot" aria-hidden="true"></span>
          <span>${clockText}</span>
        </div>
      `;
    } else {
      clockSlot.innerHTML = '';
    }

    // 2. Aviso de desbloqueo en vivo a las 00:00
    if (state.newlyUnlockedDay !== null) {
      toastSlot.innerHTML = `
        <div class="advent-calendar__unlock-toast" role="status">
          Son las 00:00 en Colombia: el Día ${escapeHtml(state.newlyUnlockedDay)} acaba de desbloquearse para ti.
        </div>
      `;
    } else {
      toastSlot.innerHTML = '';
    }

    // 3. Cuadrícula de los 31 días (evita re-montar si no cambiaron los días ni los visitados)
    const gridSignature = JSON.stringify({
      err: state.calendarError,
      loading: state.isLoadingCalendar && state.days.length === 0,
      days: state.days.map((d) => `${d.day}:${d.state}`),
      visited: Array.from(state.visitedDays).sort((a, b) => a - b),
      newly: state.newlyUnlockedDay,
    });

    if (gridSignature !== lastGridSignature) {
      lastGridSignature = gridSignature;

      if (state.calendarError && state.days.length === 0) {
        bodySlot.innerHTML = `
          <div class="advent-calendar__status-msg" role="alert">
            <p>${escapeHtml(state.calendarError)}</p>
          </div>
        `;
      } else if (state.isLoadingCalendar && state.days.length === 0) {
        bodySlot.innerHTML = `
          <p class="advent-calendar__status-msg">Preparando nuestro calendario...</p>
        `;
      } else {
        const cardsHtml = state.days
          .map((dayItem, idx) =>
            renderCalendarDayHtml(dayItem, {
              isVisited: state.visitedDays.has(dayItem.day),
              isNewlyUnlocked: state.newlyUnlockedDay === dayItem.day,
              revealIndex: idx,
              alreadyRevealed: hasInitialGridRendered,
            })
          )
          .join('');

        bodySlot.innerHTML = `<ul class="advent-calendar__grid">${cardsHtml}</ul>`;

        cleanupReveals();
        if (!hasInitialGridRendered && state.days.length > 0) {
          hasInitialGridRendered = true;
          cleanupReveals = attachScrollReveals(bodySlot);
        }
      }
    }

    // 4. Modal individual del día
    if (!state.isLoadingDayDetail && !state.dayDetailError && !state.selectedDayDetail) {
      modalSlot.innerHTML = '';
      lastAnimatedModalKey = '';
      document.body.style.overflow = '';
      return;
    }

    document.body.style.overflow = 'hidden';

    const downloadIconSvg = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
        <polyline points="7 10 12 15 17 10"></polyline>
        <line x1="12" y1="15" x2="12" y2="3"></line>
      </svg>
    `;

    const openIconSvg = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M15 3h6v6"></path>
        <path d="M10 14 21 3"></path>
        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
      </svg>
    `;

    let modalInnerHtml = '';
    let modalThemeClass = 'ivory-paper-surface';

    if (state.isLoadingDayDetail) {
      modalInnerHtml = `<p class="advent-calendar__status-msg">Abriendo sorpresa...</p>`;
    } else if (state.dayDetailError) {
      modalInnerHtml = `
        <div class="surprise-modal__provisional">
          <h2 id="surprise-modal-title" class="surprise-modal__title">Todavía sellado</h2>
          <p class="surprise-modal__text">${escapeHtml(state.dayDetailError)}</p>
          <button type="button" class="surprise-modal__ribbon" data-close-modal="true">
            Volver al calendario
          </button>
        </div>
      `;
    } else if (state.selectedDayDetail) {
      const detail = state.selectedDayDetail;
      const highlightStyle = detail.contentData?.highlightStyle;
      const isSpecialMilestone =
        detail.day === 24 || detail.day === 25 || detail.day === 31;

      if (detail.isConfigured && highlightStyle === 'night') {
        modalThemeClass = 'surprise-modal--night';
      } else if (detail.isConfigured && highlightStyle !== 'gold') {
        if (detail.day === 24) {
          modalThemeClass = 'ivory-paper-surface surprise-modal--eve';
        } else if (detail.day === 25) {
          modalThemeClass = 'surprise-modal--night surprise-modal--christmas';
        } else if (detail.day === 31) {
          modalThemeClass = 'surprise-modal--night surprise-modal--finale';
        }
      }

      const ribbonText =
        detail.day === 24
          ? 'Nochebuena · Día 24'
          : detail.day === 25
            ? 'Navidad · Día 25'
            : detail.day === 31
              ? 'Gran Cierre · Día 31'
              : `Día ${escapeHtml(detail.day)}`;

      const topRow = `
        <div class="surprise-modal__top">
          <span class="surprise-modal__ribbon ${isSpecialMilestone ? 'surprise-modal__ribbon--special' : ''}">${ribbonText}</span>
          <span class="surprise-modal__date">${escapeHtml(detail.dateLabel)}</span>
          <button
            type="button"
            class="surprise-modal__close"
            data-close-modal="true"
            aria-label="Cerrar vista del día"
          >✕</button>
        </div>
      `;

      if (detail.isConfigured) {
        const subtitleHtml = detail.subtitle
          ? `<p class="surprise-modal__subtitle">${escapeHtml(detail.subtitle)}</p>`
          : '';
        const dedicationHtml = detail.description
          ? `<p class="surprise-modal__dedication">${escapeHtml(detail.description)}</p>`
          : '';
        const paragraphs = (detail.bodyParagraphs || [])
          .map((p) => `<p class="surprise-modal__paragraph">${escapeHtml(p)}</p>`)
          .join('');
        const mediaLinkHtml = detail.contentData?.videoUrl
          ? renderMediaLinkHtml({
              url: detail.contentData.videoUrl,
              label: detail.contentData.videoLinkLabel,
              title: detail.title || `Sorpresa del Día ${detail.day}`,
            })
          : '';

        const allMedia = detail.mediaUrls || [];
        const images = allMedia.filter((a) => a.kind === 'image');
        const videos = allMedia.filter((a) => a.kind === 'video');
        const audios = allMedia.filter((a) => a.kind === 'audio');
        const pdfs = allMedia.filter(
          (a) =>
            a.kind === 'pdf' ||
            a.mimeType === 'application/pdf' ||
            (a.url && a.url.toLowerCase().includes('.pdf'))
        );

        const mediaCategoryCount =
          (images.length > 0 ? 1 : 0) +
          (videos.length > 0 ? 1 : 0) +
          (audios.length > 0 ? 1 : 0) +
          (pdfs.length > 0 ? 1 : 0);
        const useChapterHeadings = isSpecialMilestone || mediaCategoryCount > 1 || allMedia.length > 1;

        const renderSectionHeading = (label, icon) =>
          useChapterHeadings
            ? `
              <div class="surprise-modal__section-head">
                ${renderDayThematicIconSvg(icon, { size: 16 })}
                <span>${label}</span>
              </div>
            `
            : '';

        const imagesSection =
          images.length > 0
            ? `
              <div class="surprise-modal__chapter">
                ${renderSectionHeading(images.length > 1 ? 'Galería de recuerdos' : 'Un recuerdo especial', 'sparkle')}
                <div class="${images.length > 1 ? 'surprise-modal__gallery' : ''}">
                  ${images
                    .map((asset) => {
                      const safeCaption = asset.caption || detail.title || 'Recuerdo';
                      const dlUrl = asset.downloadUrl || asset.url;
                      return `
                        <figure class="surprise-modal__media">
                          <img src="${escapeHtml(asset.url)}" alt="${escapeHtml(safeCaption)}" class="surprise-modal__img" loading="lazy" />
                          <figcaption class="surprise-modal__media-footer">
                            <span class="surprise-modal__media-name">${escapeHtml(safeCaption)}</span>
                            <a href="${escapeHtml(dlUrl)}" target="_blank" rel="noopener noreferrer" class="surprise-modal__media-download">
                              ${downloadIconSvg}
                              <span>Descargar</span>
                            </a>
                          </figcaption>
                        </figure>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            `
            : '';

        const videosSection =
          videos.length > 0
            ? `
              <div class="surprise-modal__chapter">
                ${renderSectionHeading(videos.length > 1 ? 'Nuestros videos' : 'Un momento en video', 'star-christmas')}
                ${videos
                  .map((asset) => {
                    const safeCaption = asset.caption || detail.title || 'Video';
                    const dlUrl = asset.downloadUrl || asset.url;
                    return `
                      <div class="surprise-modal__media">
                        <video controls playsinline preload="metadata" class="surprise-modal__video">
                          <source src="${escapeHtml(asset.url)}" type="${escapeHtml(asset.mimeType)}" />
                        </video>
                        <div class="surprise-modal__media-footer">
                          <span class="surprise-modal__media-name">${escapeHtml(safeCaption)}</span>
                          <a href="${escapeHtml(dlUrl)}" target="_blank" rel="noopener noreferrer" class="surprise-modal__media-download">
                            ${downloadIconSvg}
                            <span>Descargar video</span>
                          </a>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            : '';

        const audiosSection =
          audios.length > 0
            ? `
              <div class="surprise-modal__chapter">
                ${renderSectionHeading(audios.length > 1 ? 'Notas de voz para ti' : 'Para que me escuches', 'heart')}
                ${audios
                  .map((asset) => {
                    const safeCaption = asset.caption || detail.title || 'Audio';
                    const dlUrl = asset.downloadUrl || asset.url;
                    return `
                      <div class="surprise-modal__audio-box">
                        <audio controls preload="metadata" class="surprise-modal__audio">
                          <source src="${escapeHtml(asset.url)}" type="${escapeHtml(asset.mimeType)}" />
                        </audio>
                        <div class="surprise-modal__media-footer surprise-modal__media-footer--inline">
                          <span class="surprise-modal__media-name">${escapeHtml(safeCaption)}</span>
                          <a href="${escapeHtml(dlUrl)}" target="_blank" rel="noopener noreferrer" class="surprise-modal__media-download">
                            ${downloadIconSvg}
                            <span>Descargar audio</span>
                          </a>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            : '';

        const pdfsSection =
          pdfs.length > 0
            ? `
              <div class="surprise-modal__chapter">
                ${renderSectionHeading(pdfs.length > 1 ? 'Cartas y documentos especiales' : 'Carta especial en PDF', 'letter')}
                ${pdfs
                  .map((asset) => {
                    const dlUrl = asset.downloadUrl || asset.url;
                    return `
                      <div class="surprise-modal__pdf-container">
                        <div class="surprise-modal__pdf-viewer-wrap">
                          <iframe
                            src="${escapeHtml(asset.url)}#toolbar=1&navpanes=0"
                            title="${escapeHtml(asset.caption || 'Carta en PDF')}"
                            class="surprise-modal__pdf-iframe"
                          ></iframe>
                        </div>
                        <div class="surprise-modal__pdf-bar">
                          <span class="surprise-modal__pdf-title">
                            ${renderDayThematicIconSvg('letter', { size: 18 })}
                            <span>${escapeHtml(asset.caption || 'Nuestra carta especial en PDF')}</span>
                          </span>
                          <div class="surprise-modal__pdf-actions">
                            <a
                              href="${escapeHtml(asset.url)}"
                              target="_blank"
                              rel="noopener noreferrer"
                              class="surprise-modal__pdf-action surprise-modal__pdf-action--secondary"
                            >
                              ${openIconSvg}
                              <span>Abrir completo</span>
                            </a>
                            <a
                              href="${escapeHtml(dlUrl)}"
                              target="_blank"
                              rel="noopener noreferrer"
                              class="surprise-modal__pdf-action"
                            >
                              ${downloadIconSvg}
                              <span>Descargar PDF</span>
                            </a>
                          </div>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            : '';

        const mediaItems = `${imagesSection}${videosSection}${audiosSection}${pdfsSection}`;

        const couponNoteHtml =
          (detail.contentType === 'coupon' || detail.couponChoice) &&
          (detail.couponChoice?.redemptionNote || detail.contentData?.redemptionNote)
            ? `<p class="surprise-modal__coupon-note">${escapeHtml(
                detail.couponChoice?.redemptionNote || detail.contentData?.redemptionNote
              )}</p>`
            : '';

        const renderChosenCouponAsset = (coupon) => {
          if (!coupon || !coupon.url) return '';
          const dlUrl = coupon.downloadUrl || coupon.url;
          const safeName = coupon.fileName || `${coupon.title}.pdf`;

          if (coupon.fileKind === 'image') {
            return `
              <figure class="surprise-modal__media coupon-chosen-asset">
                <img src="${escapeHtml(coupon.url)}" alt="${escapeHtml(coupon.title)}" class="surprise-modal__img" />
                <figcaption class="surprise-modal__media-footer">
                  <span class="surprise-modal__media-name">${escapeHtml(safeName)}</span>
                  <a href="${escapeHtml(dlUrl)}" target="_blank" rel="noopener noreferrer" class="surprise-modal__pdf-action">
                    ${downloadIconSvg}
                    <span>Descargar cupón</span>
                  </a>
                </figcaption>
              </figure>
            `;
          }

          if (coupon.fileKind === 'video') {
            return `
              <div class="surprise-modal__media coupon-chosen-asset">
                <video controls playsinline preload="metadata" class="surprise-modal__video">
                  <source src="${escapeHtml(coupon.url)}" type="${escapeHtml(coupon.mimeType || 'video/mp4')}" />
                </video>
                <div class="surprise-modal__media-footer">
                  <span class="surprise-modal__media-name">${escapeHtml(safeName)}</span>
                  <a href="${escapeHtml(dlUrl)}" target="_blank" rel="noopener noreferrer" class="surprise-modal__pdf-action">
                    ${downloadIconSvg}
                    <span>Descargar cupón</span>
                  </a>
                </div>
              </div>
            `;
          }

          if (coupon.fileKind === 'audio') {
            return `
              <div class="surprise-modal__audio-box coupon-chosen-asset">
                <audio controls preload="metadata" class="surprise-modal__audio">
                  <source src="${escapeHtml(coupon.url)}" type="${escapeHtml(coupon.mimeType || 'audio/mpeg')}" />
                </audio>
                <div class="surprise-modal__media-footer surprise-modal__media-footer--inline">
                  <span class="surprise-modal__media-name">${escapeHtml(safeName)}</span>
                  <a href="${escapeHtml(dlUrl)}" target="_blank" rel="noopener noreferrer" class="surprise-modal__pdf-action">
                    ${downloadIconSvg}
                    <span>Descargar cupón</span>
                  </a>
                </div>
              </div>
            `;
          }

          // PDF por defecto
          return `
            <div class="surprise-modal__pdf-container coupon-chosen-asset">
              <div class="surprise-modal__pdf-viewer-wrap">
                <iframe
                  src="${escapeHtml(coupon.url)}#toolbar=1&navpanes=0"
                  title="${escapeHtml(safeName)}"
                  class="surprise-modal__pdf-iframe"
                ></iframe>
              </div>
              <div class="surprise-modal__pdf-bar">
                <span class="surprise-modal__pdf-title">
                  ${renderDayThematicIconSvg('gift', { size: 18 })}
                  <span>${escapeHtml(safeName)}</span>
                </span>
                <div class="surprise-modal__pdf-actions">
                  <a
                    href="${escapeHtml(coupon.url)}"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="surprise-modal__pdf-action surprise-modal__pdf-action--secondary"
                  >
                    ${openIconSvg}
                    <span>Abrir cupón completo</span>
                  </a>
                  <a
                    href="${escapeHtml(dlUrl)}"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="surprise-modal__pdf-action"
                  >
                    ${downloadIconSvg}
                    <span>Descargar cupón</span>
                  </a>
                </div>
              </div>
            </div>
          `;
        };

        let couponOptions = '';
        if (
          detail.couponChoice &&
          Array.isArray(detail.couponChoice.coupons) &&
          detail.couponChoice.coupons.length > 0
        ) {
          const { coupons, selectedCouponId } = detail.couponChoice;
          const chosenCoupon = coupons.find((c) => c.id === selectedCouponId) || null;
          const redeemErrorHtml = state.redeemCouponError
            ? `<div class="coupon-choice__error" role="alert">${escapeHtml(state.redeemCouponError)}</div>`
            : '';

          couponOptions = `
            <div class="coupon-choice">
              <p class="coupon-choice__hint">
                ${
                  selectedCouponId
                    ? 'Ya elegiste tu cupón especial de hoy. Puedes verlo y descargarlo abajo para redimirlo cuando tú quieras.'
                    : 'Elige solo uno de estos dos cupones con el corazón. Al confirmarlo podrás descargarlo para redimirlo y la otra opción quedará sellada.'
                }
              </p>

              ${redeemErrorHtml}

              <div class="coupon-choice__grid">
                ${coupons
                  .map((coupon, idx) => {
                    const isSelected = coupon.status === 'selected';
                    const isLocked = coupon.status === 'locked';
                    const justRedeemed = Boolean(state.justRedeemedCouponId);
                    const isJustSelected = justRedeemed && isSelected;
                    const isJustLocked = justRedeemed && isLocked;
                    const isConfirming =
                      !selectedCouponId && pendingConfirmCouponId === coupon.id;

                    return `
                      <article
                        class="coupon-ticket ${isSelected ? 'coupon-ticket--selected' : ''} ${isLocked ? 'coupon-ticket--locked' : ''} ${isJustSelected ? 'coupon-ticket--just-selected' : ''} ${isJustLocked ? 'coupon-ticket--just-locked' : ''}"
                        data-coupon-card="${coupon.id}"
                      >
                        ${
                          isSelected
                            ? `<div class="coupon-wax-stamp ${isJustSelected ? 'coupon-wax-stamp--drop' : ''}" aria-hidden="true"><span>${escapeHtml(siteConfig.couple.monogram)}</span></div>`
                            : ''
                        }
                        <div class="coupon-ticket__head">
                          <span class="coupon-ticket__kicker">Cupón ${idx + 1}</span>
                          ${
                            isSelected
                              ? `<span class="coupon-ticket__badge coupon-ticket__badge--selected">Tu elección</span>`
                              : isLocked
                                ? `<span class="coupon-ticket__badge coupon-ticket__badge--locked">${renderPadlockSvg({ size: 13 })}<span>Bloqueado</span></span>`
                                : `<span class="coupon-ticket__badge">Disponible</span>`
                          }
                        </div>

                        <h3 class="coupon-ticket__title">${escapeHtml(coupon.title)}</h3>
                        ${
                          coupon.description
                            ? `<p class="coupon-ticket__desc">${escapeHtml(coupon.description)}</p>`
                            : ''
                        }

                        <div class="coupon-ticket__footer">
                          ${
                            isSelected
                              ? `
                                <div class="coupon-ticket__chosen-label">
                                  ${renderRomanticHeartSvg({ size: 15 })}
                                  <span>Elegido · Listo para redimir</span>
                                </div>
                              `
                              : isLocked
                                ? `
                                  <div class="coupon-ticket__locked-label">
                                    ${renderPadlockSvg({ size: 14 })}
                                    <span>Opción sellada al elegir el otro cupón</span>
                                  </div>
                                `
                                : isConfirming
                                  ? `
                                    <div class="coupon-ticket__confirm">
                                      <p class="coupon-ticket__confirm-text">¿Confirmas este cupón? El otro se bloqueará.</p>
                                      <div class="coupon-ticket__confirm-btns">
                                        <button
                                          type="button"
                                          class="coupon-ticket__btn coupon-ticket__btn--confirm"
                                          data-coupon-confirm="${coupon.id}"
                                          ${state.isRedeemingCoupon ? 'disabled' : ''}
                                        >
                                          ${state.isRedeemingCoupon ? 'Guardando...' : 'Sí, elegir este'}
                                        </button>
                                        <button
                                          type="button"
                                          class="coupon-ticket__btn coupon-ticket__btn--cancel"
                                          data-coupon-cancel="true"
                                          ${state.isRedeemingCoupon ? 'disabled' : ''}
                                        >
                                          Cancelar
                                        </button>
                                      </div>
                                    </div>
                                  `
                                  : `
                                    <button
                                      type="button"
                                      class="coupon-ticket__btn"
                                      data-coupon-select="${coupon.id}"
                                    >
                                      <span>Elegir este cupón</span>
                                    </button>
                                  `
                          }
                        </div>
                      </article>
                    `;
                  })
                  .join('')}
              </div>

              ${chosenCoupon ? renderChosenCouponAsset(chosenCoupon) : ''}
              ${couponNoteHtml}
            </div>
          `;
        } else if (
          detail.contentType === 'coupon' &&
          Array.isArray(detail.contentData?.options) &&
          detail.contentData.options.length > 0
        ) {
          couponOptions = `
            <ul class="surprise-modal__coupon-list">
              ${detail.contentData.options
                .map((opt) => `<li class="surprise-modal__coupon-item">${escapeHtml(opt)}</li>`)
                .join('')}
            </ul>
            ${couponNoteHtml}
          `;
        } else {
          couponOptions = couponNoteHtml;
        }

        const signature = detail.signature
          ? `<p class="surprise-modal__signature">${escapeHtml(detail.signature)}</p>`
          : '';

        modalInnerHtml = `
          ${topRow}
          <div class="surprise-modal__configured">
            ${detail.title ? `<h2 id="surprise-modal-title" class="surprise-modal__title">${escapeHtml(detail.title)}</h2>` : ''}
            ${subtitleHtml}
            ${dedicationHtml}
            ${paragraphs}
            ${mediaLinkHtml}
            ${mediaItems}
            ${couponOptions}
            ${signature}
          </div>
        `;
      } else {
        const sealIcon =
          detail.specialMilestone === 'christmas'
            ? 'star-christmas'
            : detail.specialMilestone === 'finale'
              ? 'finale-crown'
              : 'letter';

        const heading =
          detail.specialMilestone === 'christmas'
            ? 'Sorpresa especial de Navidad'
            : detail.specialMilestone === 'finale'
              ? 'Sorpresa especial de cierre'
              : `Sorpresa del ${escapeHtml(detail.dateLabel)}`;

        modalInnerHtml = `
          ${topRow}
          <div class="surprise-modal__provisional">
            <div class="surprise-modal__seal">
              ${renderDayThematicIconSvg(sealIcon, { size: 24 })}
            </div>
            <h2 id="surprise-modal-title" class="surprise-modal__title">${heading}</h2>
            ${renderEditorialStarDivider()}
            <p class="surprise-modal__text">
              Este espacio ya está desbloqueado y preparado para incorporar el detalle especial reservado para este día.
            </p>
            <span class="surprise-modal__script">${escapeHtml(siteConfig.couple.names)}</span>
          </div>
        `;
      }
    }

    const currentModalKey = state.isLoadingDayDetail
      ? 'loading'
      : state.dayDetailError
        ? `err:${state.dayDetailError}`
        : `day:${state.selectedDayDetail?.day ?? 'none'}`;
    const isFreshModalOpen = currentModalKey !== lastAnimatedModalKey;
    lastAnimatedModalKey = currentModalKey;

    modalSlot.innerHTML = `
      <div
        class="surprise-modal-overlay ${isFreshModalOpen ? 'surprise-modal-overlay--fresh' : ''}"
        data-modal-backdrop="true"
        role="dialog"
        aria-modal="true"
        aria-labelledby="surprise-modal-title"
      >
        <div class="surprise-modal ${modalThemeClass} ${isFreshModalOpen ? 'surprise-modal--fresh' : ''}">
          ${modalInnerHtml}
        </div>
      </div>
    `;

    if (state.justRedeemedCouponId) {
      const chosenCard = modalSlot.querySelector(
        `[data-coupon-card="${state.justRedeemedCouponId}"]`
      );
      if (chosenCard) {
        requestAnimationFrame(() => {
          spawnGoldSparkleBurst(chosenCard, { count: 22, spread: 105 });
        });
      }
    }
  };

  const handleGridClick = (event) => {
    const btn = /** @type {HTMLButtonElement | null} */ (
      event.target.closest('[data-day-number]')
    );
    if (!btn) return;

    const dayNumber = Number(btn.getAttribute('data-day-number'));
    if (!Number.isInteger(dayNumber)) return;

    // Día futuro bloqueado: vibración sutil + mensaje delicado (sin abrir ni consultar API)
    if (btn.getAttribute('data-locked') === 'true') {
      btn.classList.remove('calendar-day--locked-nudge');
      void btn.offsetWidth;
      btn.classList.add('calendar-day--locked-nudge');
      showLockedDayWhisper(dayNumber);
      return;
    }

    // Día desbloqueado o disponible hoy: puerta de Adviento 3D + destellos dorados + modal
    btn.classList.remove('calendar-day--opening');
    void btn.offsetWidth;
    btn.classList.add('calendar-day--opening');
    const isGrandDay = dayNumber === 24 || dayNumber === 25 || dayNumber === 31;
    spawnGoldSparkleBurst(btn, {
      count: isGrandDay ? 26 : 14,
      spread: isGrandDay ? 105 : 66,
    });
    setTimeout(() => {
      void calendarProvider.openDaySurprise(dayNumber);
    }, isGrandDay ? 340 : 280);
  };

  const handleModalClick = (event) => {
    const target = /** @type {HTMLElement} */ (event.target);

    const selectCouponBtn = target.closest('[data-coupon-select]');
    if (selectCouponBtn) {
      pendingConfirmCouponId = selectCouponBtn.getAttribute('data-coupon-select');
      renderState(calendarProvider.getState());
      return;
    }

    if (target.closest('[data-coupon-cancel="true"]')) {
      pendingConfirmCouponId = null;
      renderState(calendarProvider.getState());
      return;
    }

    const confirmCouponBtn = target.closest('[data-coupon-confirm]');
    if (confirmCouponBtn) {
      const couponId = confirmCouponBtn.getAttribute('data-coupon-confirm');
      const currentDay = calendarProvider.getState().selectedDayDetail?.day;
      if (couponId && currentDay) {
        pendingConfirmCouponId = null;
        void calendarProvider.redeemCoupon(currentDay, couponId);
      }
      return;
    }

    if (
      target.hasAttribute('data-modal-backdrop') ||
      target.closest('[data-close-modal="true"]')
    ) {
      pendingConfirmCouponId = null;
      calendarProvider.closeDaySurprise();
    }
  };

  const handleEscape = (event) => {
    if (event.key === 'Escape') {
      pendingConfirmCouponId = null;
      calendarProvider.closeDaySurprise();
    }
  };

  const handleHome = () => {
    runCinematicTransition(() => authProvider.goToHero(), { tone: 'warm' });
  };
  const handleLogout = () => {
    runCinematicTransition(() => void authProvider.logout(), { tone: 'ivory' });
  };

  homeBtn?.addEventListener('click', handleHome);
  logoutBtn?.addEventListener('click', handleLogout);
  bodySlot.addEventListener('click', handleGridClick);
  modalSlot.addEventListener('click', handleModalClick);
  window.addEventListener('keydown', handleEscape);

  const unsubscribe = calendarProvider.subscribe(renderState);
  renderState(calendarProvider.getState());
  void calendarProvider.refreshCalendar();

  return () => {
    unsubscribe();
    cleanupReveals();
    cleanupParticles();
    cleanupParallax();
    document.body.style.overflow = '';
    if (whisperTimer) clearTimeout(whisperTimer);
    homeBtn?.removeEventListener('click', handleHome);
    logoutBtn?.removeEventListener('click', handleLogout);
    bodySlot.removeEventListener('click', handleGridClick);
    modalSlot.removeEventListener('click', handleModalClick);
    window.removeEventListener('keydown', handleEscape);
  };
}
