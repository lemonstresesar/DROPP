import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  RefreshCw,
  Square,
  SwitchCamera,
  Upload,
  Video,
  Zap,
  ZapOff,
} from 'lucide-react';
import type { DroppDictionary } from '../i18n/translations';
import { uploadSignedMediaWithProgress } from '../utils/cloudinary';

interface VendorCameraRecorderProps {
  t: DroppDictionary;
  onUploaded: (payload: { videoUrl: string; posterUrl: string; label: string }) => void;
  onFallbackNativePick: () => void;
}

const MAX_DURATION_SEC = 15;

export const VendorCameraRecorder: React.FC<VendorCameraRecorderProps> = ({
  t,
  onUploaded,
  onFallbackNativePick,
}) => {
  const [open, setOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [coverBlob, setCoverBlob] = useState<Blob | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  const stopStream = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore stop race
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const clearPreview = useCallback(() => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setPreviewUrl('');
    setPreviewBlob(null);
    setCoverBlob(null);
    setCoverPreviewUrl('');
  }, [coverPreviewUrl, previewUrl]);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      setCameraError('');
      stopStream();
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === 'undefined'
      ) {
        setCameraError(t.vendor.cameraUnsupported);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode, width: { ideal: 720 }, height: { ideal: 1280 } },
          audio: true,
        });
        streamRef.current = stream;
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          await liveVideoRef.current.play().catch(() => undefined);
        }
        const videoTrack = stream.getVideoTracks()[0];
        const caps = videoTrack?.getCapabilities?.() as { torch?: boolean } | undefined;
        setTorchSupported(Boolean(caps?.torch));
      } catch {
        setCameraError(t.vendor.cameraUnsupported);
      }
    },
    [stopStream, t.vendor.cameraUnsupported]
  );

  useEffect(() => {
    if (open && !previewUrl) {
      void startCamera(facingMode);
    }
    return () => {
      if (!open) stopStream();
    };
  }, [facingMode, open, previewUrl, startCamera, stopStream]);

  useEffect(() => {
    return () => {
      stopStream();
      clearPreview();
    };
  }, [clearPreview, stopStream]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const captureCoverFromVideo = (vid: HTMLVideoElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth || 480;
    canvas.height = vid.videoHeight || 640;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setCoverBlob(blob);
        setCoverPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
      },
      'image/jpeg',
      0.85
    );
  };

  const startRecording = () => {
    const stream = streamRef.current;
    if (!stream) return;
    chunksRef.current = [];
    setElapsedSec(0);
    setCameraError('');

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported?.(m));
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);
    recorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    recorder.onstop = () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecording(false);
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      setPreviewBlob(blob);
      setPreviewUrl(url);
      if (liveVideoRef.current && liveVideoRef.current.videoWidth > 0) {
        captureCoverFromVideo(liveVideoRef.current);
      }
      stopStream();
    };

    recorder.start(250);
    setRecording(true);
    const started = Date.now();
    timerRef.current = window.setInterval(() => {
      const sec = Math.floor((Date.now() - started) / 1000);
      setElapsedSec(sec);
      if (sec >= MAX_DURATION_SEC && recorder.state === 'recording') {
        recorder.stop();
      }
    }, 250);
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
  };

  const handleUploadRecorded = async () => {
    if (!previewBlob) return;
    setUploading(true);
    setUploadPct(0);
    setCameraError('');

    const ext = previewBlob.type.includes('mp4') ? 'mp4' : 'webm';
    const videoFile = new File([previewBlob], `dropp-cam-${Date.now()}.${ext}`, {
      type: previewBlob.type || 'video/webm',
    });

    const videoRes = await uploadSignedMediaWithProgress(videoFile, 'video', 'post', (p) =>
      setUploadPct(Math.round(p.percent * 0.85))
    );
    if (!videoRes.ok) {
      setUploading(false);
      setUploadPct(null);
      setCameraError(videoRes.error);
      return;
    }

    let finalPosterUrl = '';
    if (coverBlob) {
      const coverFile = new File([coverBlob], `dropp-cover-${Date.now()}.jpg`, {
        type: 'image/jpeg',
      });
      const coverRes = await uploadSignedMediaWithProgress(coverFile, 'image', 'post', (p) =>
        setUploadPct(85 + Math.round(p.percent * 0.15))
      );
      if (coverRes.ok) finalPosterUrl = coverRes.url;
    }
    if (!finalPosterUrl) {
      finalPosterUrl = videoRes.url.replace(/\.(mp4|webm|mov)(\?.*)?$/i, '.jpg');
    }

    setUploading(false);
    setUploadPct(null);
    onUploaded({
      videoUrl: videoRes.url,
      posterUrl: finalPosterUrl,
      label: `Caméra DROPP (${Math.max(1, elapsedSec)} s)`,
    });
    clearPreview();
    setOpen(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-cta-bg)]/15 border border-[var(--dropp-accent)]/40 hover:bg-[var(--dropp-cta-bg)]/25 text-xs font-bold text-[var(--dropp-accent)] inline-flex items-center gap-2"
      >
        <Video className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{t.vendor.recordVideoBtn}</span>
      </button>
    );
  }

  return (
    <div className="p-3.5 rounded-2xl bg-[var(--dropp-surface)] border border-[var(--dropp-border-strong)] space-y-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-bold text-[var(--dropp-text)] inline-flex items-center gap-1.5">
          <Camera className="w-4 h-4 text-[var(--dropp-accent)]" aria-hidden="true" />
          <span>Caméra DROPP · {MAX_DURATION_SEC} s max</span>
        </span>
        <button
          type="button"
          onClick={() => {
            stopStream();
            clearPreview();
            setOpen(false);
          }}
          className="min-h-[30px] px-2.5 rounded-lg bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-[11px] font-semibold text-[var(--dropp-muted)]"
        >
          {t.actions.close}
        </button>
      </div>

      {cameraError && (
        <div className="p-3 rounded-xl bg-[#E5484D]/15 border border-[#E5484D]/40 text-xs text-[#FCA5A5] space-y-2">
          <p>{cameraError}</p>
          <button
            type="button"
            onClick={() => {
              stopStream();
              setOpen(false);
              onFallbackNativePick();
            }}
            className="min-h-[34px] px-3 rounded-lg bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-[11px] font-bold text-[var(--dropp-text)] inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.vendor.chooseVideoBtn}</span>
          </button>
        </div>
      )}

      {!previewUrl ? (
        <div className="space-y-2.5">
          <div className="relative aspect-[9/16] max-h-[360px] mx-auto rounded-2xl overflow-hidden bg-black">
            <video
              ref={liveVideoRef}
              muted
              playsInline
              autoPlay
              className="w-full h-full object-cover"
            />
            <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-black/75 text-white text-xs font-bold tabular-nums">
              {recording
                ? `${elapsedSec}s / ${MAX_DURATION_SEC}s`
                : `Prêt (${MAX_DURATION_SEC}s)`}
            </div>
            <div className="absolute top-3 right-3 flex items-center gap-1.5">
              <button
                type="button"
                disabled={recording}
                onClick={() =>
                  setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                }
                aria-label="Changer de caméra"
                className="w-9 h-9 rounded-full bg-black/75 text-white flex items-center justify-center disabled:opacity-40"
              >
                <SwitchCamera className="w-4 h-4" aria-hidden="true" />
              </button>
              {torchSupported && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  aria-label="Activer ou couper le flash"
                  className="w-9 h-9 rounded-full bg-black/75 text-white flex items-center justify-center"
                >
                  {torchOn ? (
                    <Zap className="w-4 h-4 text-[#F5A524]" aria-hidden="true" />
                  ) : (
                    <ZapOff className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
            <div className="absolute bottom-3 inset-x-0 flex justify-center">
              {!recording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  aria-label="Démarrer l’enregistrement vidéo"
                  className="w-14 h-14 rounded-full bg-[var(--dropp-cta-bg)] border-4 border-white text-white flex items-center justify-center shadow-lg"
                >
                  <Video className="w-5 h-5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  aria-label="Arrêter l’enregistrement vidéo"
                  className="w-14 h-14 rounded-full bg-[#E5484D] border-4 border-white text-white flex items-center justify-center shadow-lg"
                >
                  <Square className="w-5 h-5 fill-white" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <video
              ref={previewVideoRef}
              src={previewUrl}
              controls
              playsInline
              className="w-full max-h-[280px] rounded-xl bg-black object-contain"
            />
            <div className="space-y-2 text-xs">
              <div className="font-semibold text-[var(--dropp-text)]">Couverture vidéo</div>
              {coverPreviewUrl && (
                <img
                  src={coverPreviewUrl}
                  alt="Aperçu couverture"
                  className="w-28 aspect-[3/4] object-cover rounded-xl border border-[var(--dropp-border)]"
                />
              )}
              <button
                type="button"
                onClick={() => {
                  if (previewVideoRef.current) captureCoverFromVideo(previewVideoRef.current);
                }}
                className="min-h-[34px] px-3 rounded-lg bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-[11px] font-semibold text-[var(--dropp-text)]"
              >
                Capturer l’image actuelle comme couverture
              </button>
            </div>
          </div>

          {uploading && uploadPct !== null && (
            <div className="w-full h-2 rounded-full bg-[var(--dropp-bg)] overflow-hidden">
              <div
                className="h-full bg-[var(--dropp-cta-bg)] transition-all"
                style={{ width: `${uploadPct}%` }}
              />
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                clearPreview();
                void startCamera(facingMode);
              }}
              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--dropp-bg)] border border-[var(--dropp-border)] text-xs font-semibold text-[var(--dropp-text)] inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refaire</span>
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={handleUploadRecorded}
              className="min-h-[40px] px-4 rounded-xl bg-[var(--dropp-cta-bg)] hover:bg-[var(--dropp-cta-hover)] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {uploading
                  ? `${t.vendor.uploadingMedia}${uploadPct !== null ? ` (${uploadPct}%)` : ''}`
                  : 'Utiliser cette vidéo'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
