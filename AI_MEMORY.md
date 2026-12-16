# AI MEMORY — María y Ángel: Una Navidad Juntos (Calendario de Adviento 2026)

> **Propósito de este documento:** Memoria técnica y funcional completa del proyecto **«María y Ángel: una Navidad juntos»** para continuidad en futuras sesiones de desarrollo, mantenimiento y ampliaciones.  
> **Última actualización:** 16 de diciembre de 2026  
> **Repositorio GitHub:** `https://github.com/angelrodriguez266-cpu/Calendario` (rama `main`)  
> **Despliegue en producción:** Vercel (Serverless + CDN estático) + Supabase (Auth, Postgres + RLS, Storage privado)

---

## 1. Visión del Proyecto e Identidad Visual

Aplicación web privada, romántica e interactiva creada por Ángel para María durante **diciembre de 2026**.

### Dirección de Arte (Inmutable)
- **Concepto:** Cinematográfico + editorial navideño (película romántica, fotografía cálida, luces bokeh, papel artesanal, cero estética infantil ni emojis como iconografía).
- **Paleta oficial exacta (CSS variables en `public/styles/tokens.css`):**
  - Verde noche: `#263B32` (`--color-verde-noche`)
  - Rojo borgoña: `#783441` (`--color-borgona`)
  - Marfil cálido: `#F3EBDD` (`--color-marfil`)
  - Oro champán: `#C6A46F` (`--color-oro-champan`)
  - Rosa antiguo: `#C18C83` (`--color-rosa-antiguo`)
  - Negro cálido: `#292724` (`--color-negro-calido`)
- **Tipografías (Google Fonts):**
  - `Bodoni Moda`: títulos y encabezados editoriales
  - `DM Sans`: textos, interfaz, botones y formularios
  - `Allura`: frases románticas, subtítulos especiales y firmas manuscritas

---

## 2. Arquitectura Técnica

La aplicación funciona con **Node.js (>= 20)** sin bundler de frontend (ES Modules nativos + CSS modular) y compila el servidor TypeScript en un único bundle Serverless para Vercel mediante `esbuild`.

### Scripts clave (`package.json`)
- `npm run dev` → Servidor local en `http://localhost:3000` (`node --watch --env-file-if-exists=.env.local src/server/server.ts`)
- `npm run build` → Compila `src/server/server.ts` a `api/index.js` (ESM, `node20`) para Vercel Serverless
- `npm run hash-password` → Genera hash `scrypt` para la clave de acceso de María (`scripts/hash-password.mjs`)

### Estructura de archivos principales
```text
├── api/index.js                     # Bundle Serverless generado por `npm run build` (export default handler)
├── vercel.json                      # Rewrites de rutas dinámicas hacia /api/index y estáticos desde public/
├── src/
│   ├── data/calendarDays.ts         # Definición base de los 31 días (hitos: 24 eve, 25 christmas, 31 finale)
│   ├── types/
│   │   ├── calendar.ts              # Tipos públicos (PublicDayCardDTO, UnlockedDayDetailDTO, PublicCouponChoiceDTO)
│   │   └── admin.ts                 # Tipos administrativos y filas de Supabase
│   └── server/
│       ├── server.ts                # Router principal (HTML shells, API pública, /admin, static, SSE local)
│       ├── htmlShell.ts             # Shell HTML público con favicon SVG y bootstrap seguro
│       ├── adminHtmlShell.ts        # Shell HTML independiente para /admin
│       ├── passwordAuth.ts          # Validación scrypt timing-safe + rate limiting (acepta inicial mayús/minús)
│       ├── sessionToken.ts          # Cookies HttpOnly + Secure + SameSite=Strict firmadas con HMAC-SHA256
│       ├── bogotaTime.ts            # Reloj oficial en zona horaria America/Bogota (UTC-5)
│       ├── adminSession.ts          # Sesiones independientes para /admin + rate limiting
│       ├── adminRoutes.ts           # Endpoints /api/admin/* (auth, dashboard, CRUD días, uploads directos, reset cupón)
│       ├── fileValidation.ts        # Validación MIME/extensión/tamaño + inferencia MIME canónica
│       └── supabaseClient.ts        # Cliente REST/Auth/Storage (URLs firmadas 1h, &download=, signed upload URLs)
├── public/
│   ├── images/Foto1.jpg             # Fotografía real de María y Ángel en la portada
│   ├── styles/                      # tokens.css, base.css, motion.css, decorative.css, hero.css,
│   │                                # private-access.css, calendar.css, calendar-day.css, admin.css
│   └── js/
│       ├── main.js                  # Orquestador de las 3 secciones públicas
│       ├── config/siteConfig.js     # Textos y ruta de portada (/images/Foto1.jpg)
│       ├── motion/MotionEngine.js   # Partículas en 3 planos, parallax, scroll reveals, transiciones y spawnGoldSparkleBurst
│       ├── providers/
│       │   ├── AuthenticationProvider.js
│       │   └── CalendarProvider.js  # Sincronización 00:00 Colombia, visibilidad y redeemCoupon()
│       ├── utils/mediaLinkHelper.js # Soporte para enlaces externos de video/media (YouTube, Drive, etc.)
│       ├── components/
│       │   ├── HeroSection.js       # Portada cinematográfica 5 capas + Ken Burns + secuencia 6 tiempos
│       │   ├── PrivateAccess.js     # Sobre borgoña 3D animado con sello de cera M&A y cintas de terciopelo
│       │   ├── AdventCalendar.js    # Calendario 31 días, modal tipo carta, visor PDF, descargas, cupones y días 24/25/31
│       │   ├── CalendarDay.js       # Tarjeta de día con estados: locked, today, unlocked, eve (24), christmas (25), finale (31)
│       │   └── DecorativeElements.js
│       └── admin/
│           ├── adminMain.js         # Layout SPA del panel /admin con transiciones entre vistas
│           ├── adminApi.js          # Fetch JSON + carga directa firmada a Supabase Storage (soporta hasta 100 MB en Vercel)
│           ├── lucideIcons.js       # Íconos SVG Lucide inline
│           └── components/
│               ├── AdminLogin.js
│               ├── AdminDashboard.js
│               ├── SurpriseEditor.js        # Editor completo: carta, video/enlace, audio, galería, 2 cupones y días 24/25/31
│               ├── SurprisePreviewModal.js  # Vista previa fiel Escritorio/Móvil + simulación interactiva de cupones
│               └── AdminSections.js         # Biblioteca de archivos, resumen de Cupones y Configuración
└── supabase/migrations/
    ├── 001_initial_schema_and_rls.sql       # Tablas admin_users, calendar_days, surprises, surprise_files + RLS estricto
    └── 002_storage_buckets_and_policies.sql # Buckets privados surprise-media y surprise-documents + políticas
```

---

## 3. Funcionalidades Implementadas

### A. Experiencia Pública de María (`/`, `/?acceso=privado`, `/calendario`)
1. **Portada cinematográfica:** Fotografía real (`public/images/Foto1.jpg`) con zoom lento Ken Burns, luces bokeh cálidas, nieve multipaso, ramas de pino con movimiento al viento y revelación escalonada en 6 tiempos.
2. **Acceso privado protegido en servidor:**
   - Sobre borgoña 3D animado con sello de cera `M&A` que se abre al ingresar la clave correcta.
   - Clave verificada en servidor con `scrypt` (`timingSafeEqual`) + cookie `HttpOnly`, `Secure`, `SameSite=Strict`.
   - Acepta tanto inicial mayúscula como minúscula (`Adillita` y `adillita`) e ignora espacios accidentales.
   - Bloqueo de acceso directo a `/calendario` sin sesión válida (redirección `302` desde servidor).
3. **Calendario interactivo de 31 días (Diciembre 2026 — `America/Bogota`):**
   - Cuadrícula de 7 columnas en escritorio y 3 columnas en móvil.
   - Reloj oficial calculado en el servidor (`America/Bogota`) sincronizado con `calendar_days.unlock_at` de Supabase.
   - Desbloqueo automático a las 00:00 sin recargar (temporizador exacto de medianoche + refresco al volver a la pestaña; en Vercel no se mantiene SSE infinito para evitar timeouts `504`).
   - Días futuros bloqueados con vibración sutil y mensaje delicado (*«Esta sorpresa todavía está esperando su momento»*).
4. **Visor de contenidos y descargas reales:**
   - **Cartas:** Dedicatoria + cuerpo preservando saltos de línea (`white-space: pre-line`) + firma manuscrita.
   - **PDFs:** Visor incrustado (`<iframe>`) + botón **«Abrir completo»** (lectura cómoda en móvil) + botón **«Descargar PDF»** usando parámetro nativo `&download=` de Supabase para forzar descarga real cross-origin.
   - **Fotos, Videos y Audios:** Reproductores integrados + enlace externo de video (`mediaLinkHelper.js`) + botón de descarga real en cada archivo.
   - URLs firmadas temporales válidas por **1 hora** (`3600s`).
5. **Sistema de 2 Cupones Exclusivos (Elige 1 de 2):**
   - Antes de elegir, el servidor **no entrega la URL de ninguno de los 2 archivos**.
   - Confirmación inline elegante antes de sellar la decisión.
   - Endpoint `POST /api/calendar/:day/redeem-coupon` valida sesión, fecha desbloqueada y persiste `selectedCouponId` + `selectedAt` en `surprises.content_data` (Supabase).
   - Al elegir: animación de **sello de cera `M&A`** cayendo sobre el cupón elegido + ráfaga de destellos dorados + despliegue del archivo descargable; el cupón no elegido queda **bloqueado permanentemente** en UI y en servidor (nunca recibe URL firmada).
6. **Edición Especial de Gala para Días 24, 25 y 31 (Multicontenido):**
   - **Día 24 (Nochebuena):** Tarjeta con halo cálido de vela + modal marfil dorado con marco doble.
   - **Día 25 (Navidad):** Tarjeta con estrella dorada + modal verde noche con reflejos borgoña y oro champán.
   - **Día 31 (Gran Cierre):** Tarjeta con constelación dorada + modal de gala de cierre.
   - Permiten combinar **todo a la vez**: carta + firma + galería de múltiples fotos (cuadrícula de 2 columnas) + videos + enlaces externos + audios + PDFs + 2 cupones exclusivos opcionales, organizados en capítulos editoriales.
7. **Sistema de Motion Graphics:**
   - Apertura 3D tipo puerta de Adviento al tocar un día (`adventDoorOpen`) + ráfaga de partículas doradas (`spawnGoldSparkleBurst`).
   - Modal desplegable 3D tipo carta/sobre (`modalEnvelopeUnfold`) con barrido dorado (`modalGoldSheen`) y entrada escalonada del contenido.
   - Respeto estricto a `@media (prefers-reduced-motion: reduce)`.

### B. Panel de Administración Privado (`/admin`)
- Ruta oculta e independiente, autenticada con **Supabase Auth** + doble verificación contra `public.admin_users` (RLS activo, nunca `user_metadata`) y lista blanca `ADMIN_ALLOWED_EMAILS`.
- **Dashboard:** Estadísticas de los 31 días, estado de publicación y vista rápida interactiva.
- **Gestión de los 31 días:** Búsqueda, filtros por estado/tipo, edición, eliminación con confirmación y vista previa.
- **Subida directa a Supabase Storage:** Flujo `upload-init` → `PUT` directo con progreso 0–100% → `upload-complete`, evitando el límite de 4.5 MB de Vercel Serverless (admite fotos hasta 15 MB, PDFs hasta 25 MB, audios hasta 35 MB y videos hasta 100 MB).
- **Constructor de 2 Cupones + Modo Especial 24/25/31:** Permite subir archivos individuales para Cupón 1 y Cupón 2, ver en tiempo real cuál eligió María y usar **«Reiniciar elección»** (`POST /api/admin/surprises/:day/reset-coupon`) si se hacen pruebas.
- **Vista previa fiel:** Modo Escritorio/Móvil + simulación interactiva de la elección de cupones sin guardar ni publicar.

---

## 4. Base de Datos y Storage (Supabase)

- **Tablas principales (con RLS estricto, `anon` revocado):**
  - `public.admin_users` (`user_id`, `email`, `created_at`)
  - `public.calendar_days` (`id`, `day_number` 1..31, `unlock_at` TIMESTAMPTZ en `America/Bogota`)
  - `public.surprises` (`id`, `calendar_day_id`, `title`, `subtitle`, `description`, `content_type`, `content_data` JSONB, `status` `draft | scheduled | published`)
  - `public.surprise_files` (`id`, `surprise_id`, `bucket_name`, `storage_path`, `file_name`, `file_type`, `file_size`, `media_role`, `display_order`)
- **Buckets privados (`public = false`):**
  - `surprise-media` (imágenes JPG/PNG/WEBP/GIF, videos MP4/WEBM/MOV, audios MP3/WAV/M4A/OGG)
  - `surprise-documents` (PDF)
- **Nota operativa:** En el plan gratuito de Supabase el proyecto se pausa tras 7 días continuos sin actividad; durante diciembre el uso diario lo mantiene activo automáticamente.

---

## 5. Variables de Entorno Requeridas (Nunca subir valores reales a Git)

Configuradas en `.env.local` (local, ignorado por `.gitignore`) y en **Vercel → Settings → Environment Variables**:

- `NODE_ENV=production`
- `CALENDAR_PASSWORD_HASH` (hash `scrypt` generado con `npm run hash-password`)
- `SESSION_SECRET` (secreto aleatorio >= 32 caracteres para firmar cookies `HttpOnly`)
- `SUPABASE_URL` (URL del proyecto Supabase)
- `SUPABASE_PUBLISHABLE_KEY` (clave pública `sb_publishable_...`)
- `SUPABASE_SERVICE_ROLE_KEY` (clave secreta `sb_secret_...`, **solo servidor**)
- `ADMIN_ALLOWED_EMAILS` (correo del administrador autorizado)

*(La carpeta local `Cartas/` permanece fuera de Git para proteger los archivos personales.)*

---

## 6. Historial Resumido de Hitos y Commits (`main`)

1. `922cc0b` — Construcción inicial completa: portada, acceso privado, calendario 31 días, motion graphics base y panel `/admin` con Supabase.
2. `921fbb0` / `705925e` / `ee5eb7d` — Adaptación a Vercel Serverless (`esbuild` bundle en `api/index.js` con `export default handler` y `vercel.json`).
3. `90d2324` — Integración de fotografía real de la pareja (`public/images/Foto1.jpg`) en la portada.
4. `424f27a` / `c91b08e` — Visor PDF integrado + botón de descarga + auto-creación de buckets y diagnóstico claro de errores de Supabase.
5. `892bcae` — Validación de clave aceptando tanto `Adillita` como `adillita`.
6. `b7e1ca4` — Auditoría exhaustiva: subida directa firmada a Supabase (sin límite 4.5 MB de Vercel), descargas reales cross-origin (`&download=`), eliminación de timeouts SSE `504` en Vercel, sincronización de `unlock_at`, preservación de saltos de línea y favicon SVG.
7. `1416aca` — Sistema de **2 cupones exclusivos** por día con bloqueo en servidor, descarga del elegido y control/reinicio desde `/admin`.
8. `6e179ce` — Motion graphics ampliados: puertas 3D de Adviento, ráfagas doradas, apertura tipo sobre/carta en el modal, ceremonia de sello de cera `M&A` en cupones, Día 24 (Nochebuena) y microinteracciones en `/admin`.
9. `d9949eb` — Soporte para agregar enlaces externos de video/media (`mediaLinkHelper.js`) por día.
10. `45a2681` — **Edición Especial de Gala Multicontenido** para Días **24, 25 y 31** (carta + firma + galería de fotos + videos/enlaces + audios + PDFs + cupones opcionales todos juntos).

---

## 7. Reglas Clave para Futuras Sesiones de IA

1. **Siempre ejecutar `npm run build` después de editar cualquier archivo dentro de `src/`** para mantener actualizado `api/index.js` antes de hacer `git push` a Vercel.
2. **Nunca comprometer `.env.local`, `Cartas/` ni claves secretas** en Git.
3. **Conservar la identidad visual exacta** (paleta de 6 colores + Bodoni Moda / DM Sans / Allura + respeto por `prefers-reduced-motion`).
4. **No usar `user_metadata` para autorización** y mantener las URLs de Storage estrictamente privadas mediante enlaces firmados temporales generados en el servidor.
5. Verificar siempre con `npx tsc --noEmit`, `npm run build` y `node --check` sobre los archivos modificados en `public/js/`.
