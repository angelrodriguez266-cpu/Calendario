export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const CONTENT_TYPE_LABELS = {
  letter: 'Carta',
  video: 'Video o enlace',
  audio: 'Audio',
  gallery: 'Fotografía o galería',
  coupon: 'Cupón o experiencia',
  special: 'Sorpresa especial',
};

export const STATUS_LABELS = {
  empty: 'Sin contenido',
  draft: 'Borrador',
  scheduled: 'Programado',
  published: 'Publicado',
};

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export async function adminFetchJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const payload = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data: payload };
}

function putFileDirectToSignedUrl({ signedUploadUrl, file, contentType, onProgress }) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signedUploadUrl, true);
    xhr.setRequestHeader('Content-Type', contentType || 'application/octet-stream');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.min(95, Math.round((event.loaded / event.total) * 95)));
      }
    };

    xhr.onload = () => {
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        responseText: xhr.responseText || '',
      });
    };

    xhr.onerror = () => {
      resolve({ ok: false, status: 0, responseText: 'NETWORK_ERROR' });
    };

    xhr.send(file);
  });
}

function uploadViaServerFallback({ file, dayNumber, mediaRole, onProgress }) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/files/upload', true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Day-Number', String(dayNumber));
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    xhr.setRequestHeader('X-Media-Role', mediaRole);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = {};
      }
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        data,
      });
    };

    xhr.onerror = () => {
      resolve({
        ok: false,
        status: 0,
        data: { error: 'Error de red durante la subida del archivo.' },
      });
    };

    xhr.send(file);
  });
}

/**
 * Sube un archivo privado directamente a Supabase Storage mediante URL firmada
 * (soporta videos hasta 100 MB sin chocar con el límite de 4.5 MB de Vercel),
 * con respaldo automático al servidor para archivos pequeños si fuera necesario.
 */
export async function uploadAdminFileWithProgress({
  file,
  dayNumber,
  mediaRole = 'primary',
  onProgress,
}) {
  const initRes = await adminFetchJson('/api/admin/files/upload-init', {
    method: 'POST',
    body: JSON.stringify({
      dayNumber,
      fileName: file.name,
      mimeType: file.type || '',
      sizeBytes: file.size,
      mediaRole,
    }),
  });

  if (!initRes.ok) {
    // Error de validación o autorización: devolver directamente
    if (initRes.status >= 400 && initRes.status < 500) {
      return initRes;
    }
    // Respaldo para archivos pequeños si fallara init
    if (file.size <= 4 * 1024 * 1024) {
      return uploadViaServerFallback({ file, dayNumber, mediaRole, onProgress });
    }
    return initRes;
  }

  const { signedUploadUrl, bucket, storagePath, fileName, canonicalMimeType } = initRes.data;

  const putRes = await putFileDirectToSignedUrl({
    signedUploadUrl,
    file,
    contentType: canonicalMimeType,
    onProgress,
  });

  if (!putRes.ok) {
    // Respaldo al servidor solo si el archivo cabe dentro del límite de Vercel (4 MB)
    if (file.size <= 4 * 1024 * 1024) {
      return uploadViaServerFallback({ file, dayNumber, mediaRole, onProgress });
    }
    return {
      ok: false,
      status: putRes.status,
      data: {
        error: `No se pudo subir el archivo a Supabase Storage (${putRes.status || 'red'}). Intenta nuevamente.`,
      },
    };
  }

  if (typeof onProgress === 'function') onProgress(98);

  const completeRes = await adminFetchJson('/api/admin/files/upload-complete', {
    method: 'POST',
    body: JSON.stringify({
      dayNumber,
      bucket,
      storagePath,
      fileName,
      fileType: canonicalMimeType,
      fileSize: file.size,
      mediaRole,
    }),
  });

  if (completeRes.ok && typeof onProgress === 'function') {
    onProgress(100);
  }

  return completeRes;
}
