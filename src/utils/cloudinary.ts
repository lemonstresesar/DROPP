import { DEMO_MODE } from '../demo/config';

export interface MediaOptimizationOptions {
  dataSaver: boolean;
  effectiveType?: string;
  isThumbnail?: boolean;
}

/**
 * Optimizes Cloudinary URLs with f_auto,q_auto and caps resolution to 480p on slow/data-saver
 * connections or 720p max on fast connections. Non-Cloudinary local assets pass through cleanly.
 */
export function buildCloudinaryMediaUrl(
  rawUrl: string,
  options: MediaOptimizationOptions
): string {
  if (!rawUrl) return '';
  const isCloudinary = rawUrl.includes('res.cloudinary.com') && rawUrl.includes('/upload/');
  if (!isCloudinary) {
    return rawUrl;
  }

  const isSlowNetwork =
    options.dataSaver ||
    options.effectiveType === 'slow-2g' ||
    options.effectiveType === '2g' ||
    options.effectiveType === '3g';

  const maxHeight = options.isThumbnail ? 360 : isSlowNetwork ? 480 : 720;
  const quality = options.dataSaver ? 'q_auto:eco' : 'q_auto:good';
  const transform = `f_auto,${quality},h_${maxHeight},c_limit`;

  const [prefix, suffix] = rawUrl.split('/upload/');
  if (!suffix) return rawUrl;
  if (suffix.startsWith('f_auto')) return rawUrl;
  return `${prefix}/upload/${transform}/${suffix}`;
}

export type SignedUploadResult =
  | { ok: true; url: string; mode: 'cloudinary' }
  | { ok: false; error: string; url?: never };

export type UploadPurpose =
  | 'post'
  | 'story'
  | 'kyc'
  | 'rfq'
  | 'chat'
  | 'dispute'
  | 'review'
  | 'cert'
  | 'avatar';

export interface UploadProgressInfo {
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  speedKbps: number;
}

async function compressDemoImageToDataUrl(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined') return dataUrl;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Format image non supporté.'));
    el.src = dataUrl;
  });

  const maxDim = 640;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.8);
}

async function simulateDemoUpload(
  file: File,
  resourceType: 'image' | 'video' | 'raw',
  onProgress?: (info: UploadProgressInfo) => void,
  signal?: AbortSignal
): Promise<SignedUploadResult> {
  if (signal?.aborted) {
    return { ok: false, error: 'Téléversement annulé.' };
  }

  const totalBytes = Math.max(1024, file.size || 64 * 1024);
  const steps = [25, 65, 100];
  for (const pct of steps) {
    if (signal?.aborted) {
      return { ok: false, error: 'Téléversement annulé par l’utilisateur.' };
    }
    onProgress?.({
      percent: pct,
      loadedBytes: Math.round((totalBytes * pct) / 100),
      totalBytes,
      speedKbps: 850,
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 260));
  }

  if (signal?.aborted) {
    return { ok: false, error: 'Téléversement annulé par l’utilisateur.' };
  }

  if (resourceType === 'image') {
    const url = await compressDemoImageToDataUrl(file);
    return { ok: true, url, mode: 'cloudinary' };
  }

  const blobUrl = URL.createObjectURL(file);
  return { ok: true, url: blobUrl, mode: 'cloudinary' };
}

async function fetchUploadSignature(purpose: UploadPurpose): Promise<
  | {
      ok: true;
      cloudName: string;
      apiKey: string;
      timestamp: number;
      folder?: string;
      signature: string;
    }
  | { ok: false; error: string }
> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      error: 'Connexion hors ligne : l’envoi de fichiers nécessite une connexion Internet.',
    };
  }

  const { getFirebaseServices } = await import('../lib/firebase');
  const { auth } = await getFirebaseServices();
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) {
    return {
      ok: false,
      error: 'Session expirée : reconnectez-vous pour envoyer ce fichier.',
    };
  }

  const signRes = await fetch('/api/cloudinary/sign', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ purpose }),
  });

  const sig = (await signRes.json().catch(() => ({}))) as {
    configured?: boolean;
    error?: string;
    cloudName?: string;
    apiKey?: string;
    timestamp?: number;
    folder?: string;
    signature?: string;
  };

  const rawClient =
    (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_CLOUDINARY_CLOUD_NAME) || '';
  const clientCloudName =
    typeof rawClient === 'string' ? rawClient.trim().replace(/^["']|["']$/g, '').trim() : '';

  const cleanServerCloudName =
    typeof sig.cloudName === 'string' ? sig.cloudName.trim().replace(/^["']|["']$/g, '').trim() : '';

  if (!signRes.ok || !sig.configured || !cleanServerCloudName || !sig.apiKey || !sig.signature || !sig.timestamp) {
    if (clientCloudName) {
      return {
        ok: true,
        cloudName: clientCloudName,
        apiKey: '',
        timestamp: Math.floor(Date.now() / 1000),
        folder: `dropp/${purpose}`,
        signature: '',
      };
    }
    return {
      ok: false,
      error:
        sig.error ||
        'Cloudinary n’est pas configuré sur le serveur ou via VITE_CLOUDINARY_CLOUD_NAME. Impossible d’enregistrer ce fichier.',
    };
  }

  return {
    ok: true,
    cloudName: cleanServerCloudName,
    apiKey: String(sig.apiKey).trim().replace(/^["']|["']$/g, ''),
    timestamp: sig.timestamp,
    folder: sig.folder,
    signature: sig.signature,
  };
}

export function uploadSignedMediaWithProgress(
  file: File,
  resourceType: 'image' | 'video' | 'raw',
  purpose: UploadPurpose = 'post',
  onProgress?: (info: UploadProgressInfo) => void,
  signal?: AbortSignal
): Promise<SignedUploadResult> {
  return (async () => {
    try {
      if (DEMO_MODE) {
        return await simulateDemoUpload(file, resourceType, onProgress, signal);
      }

      const sig = await fetchUploadSignature(purpose);
      if (!sig.ok) return sig;

      const formData = new FormData();
      formData.append('file', file);
      if (sig.signature) {
        formData.append('api_key', sig.apiKey);
        formData.append('timestamp', String(sig.timestamp));
        formData.append('signature', sig.signature);
      } else {
        const defaultPreset =
          (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_CLOUDINARY_UPLOAD_PRESET) ||
          'dropp_unsigned';
        formData.append('upload_preset', defaultPreset);
      }
      if (sig.folder) {
        formData.append('folder', sig.folder);
      }

      const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloudName)}/${resourceType}/upload`;
      const startedAt = Date.now();

      return await new Promise<SignedUploadResult>((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url, true);

        const onAbort = () => {
          xhr.abort();
          resolve({ ok: false, error: 'Téléversement annulé par l’utilisateur.' });
        };

        if (signal) {
          if (signal.aborted) {
            resolve({ ok: false, error: 'Téléversement annulé.' });
            return;
          }
          signal.addEventListener('abort', onAbort, { once: true });
        }

        xhr.upload.onprogress = (ev) => {
          if (!ev.lengthComputable || !onProgress) return;
          const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
          const speedKbps = Math.round(ev.loaded / 1024 / elapsedSec);
          const percent = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
          onProgress({
            percent,
            loadedBytes: ev.loaded,
            totalBytes: ev.total,
            speedKbps,
          });
        };

        xhr.onerror = () => {
          signal?.removeEventListener('abort', onAbort);
          resolve({ ok: false, error: 'Erreur réseau lors du téléversement Cloudinary.' });
        };

        xhr.onload = () => {
          signal?.removeEventListener('abort', onAbort);
          try {
            const parsed = JSON.parse(xhr.responseText || '{}') as {
              secure_url?: string;
              error?: { message?: string };
            };
            if (xhr.status >= 200 && xhr.status < 300 && parsed.secure_url) {
              resolve({ ok: true, url: parsed.secure_url, mode: 'cloudinary' });
            } else {
              const rawMessage =
                parsed.error?.message ||
                `Échec du téléversement Cloudinary (${xhr.status}).`;
              let formattedMessage = rawMessage;
              if (rawMessage.toLowerCase().includes('invalid cloud_name')) {
                formattedMessage = `Cloudinary : « ${rawMessage} ». Le nom de cloud actuel reçu est « ${sig.cloudName} ». Si vous venez de renommer votre Cloud Name sur Cloudinary ou de modifier la variable sur Vercel, vous DEVEZ redéployer votre projet sur Vercel (onglet Deployments > trois points (...) > Redeploy) pour que le nouveau nom prenne effet.`;
              }
              resolve({
                ok: false,
                error: formattedMessage,
              });
            }
          } catch {
            resolve({
              ok: false,
              error: `Réponse Cloudinary illisible (${xhr.status}).`,
            });
          }
        };

        xhr.send(formData);
      });
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Erreur réseau lors du téléversement vers Cloudinary.',
      };
    }
  })();
}

export async function uploadSignedMedia(
  file: File,
  resourceType: 'image' | 'video' | 'raw',
  purpose: UploadPurpose = 'post'
): Promise<SignedUploadResult> {
  return uploadSignedMediaWithProgress(file, resourceType, purpose);
}
