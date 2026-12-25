import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, ImagePlus, RefreshCw, RotateCcw, SwitchCamera, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { compressImageToDataUrl } from '../utils/imageUtils';

interface CameraModalProps {
  title?: string;
  onCapture: (imageDataUrl: string) => void;
  onClose: () => void;
}

export const CameraModal: React.FC<CameraModalProps> = ({
  title = 'Mag-picture o Mag-upload',
  onCapture,
  onClose,
}) => {
  const dialogRef = useDialogFocus(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCamRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const cameraReqSeqRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const stopCamera = useCallback(() => {
    cameraReqSeqRef.current += 1;
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (mountedRef.current) {
      setCameraActive(false);
    }
  }, []);

  const startCamera = async (mode: 'environment' | 'user') => {
    if (busy) return;
    stopCamera();
    const reqId = ++cameraReqSeqRef.current;
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera preview is unavailable here. Use "Phone Cam App" or "Upload" below!');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: mode } },
        audio: false,
      });
      if (!mountedRef.current || reqId !== cameraReqSeqRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setCameraActive(true);
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        if (!mountedRef.current || reqId !== cameraReqSeqRef.current) return;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch {
      if (!mountedRef.current || reqId !== cameraReqSeqRef.current) return;
      setCameraError(
        'Hindi na-open yung live webcam (no permission or no camera). Puwede mong gamitin yung "Phone Cam App" or "Upload from Gallery / Files" buttons below!',
      );
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cameraReqSeqRef.current += 1;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopCamera();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, stopCamera]);

  const handleSnapFromVideo = () => {
    if (busy) return;
    const video = videoRef.current;
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      setCameraError('Naghahanda pa ang camera. Maghintay ng isang segundo at i-snap ulit.');
      return;
    }
    const maxDimension = 1200;
    let targetW = video.videoWidth;
    let targetH = video.videoHeight;
    if (targetW > maxDimension || targetH > maxDimension) {
      const ratio = Math.min(maxDimension / targetW, maxDimension / targetH);
      targetW = Math.max(1, Math.round(targetW * ratio));
      targetH = Math.max(1, Math.round(targetH * ratio));
    }
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    stopCamera();
    setSubmitting(false);
    setPreviewUrl(dataUrl);
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || busy) {
      e.target.value = '';
      return;
    }
    setBusy(true);
    setCameraError(null);
    try {
      const compressed = await compressImageToDataUrl(file);
      if (!mountedRef.current) return;
      stopCamera();
      setSubmitting(false);
      setPreviewUrl(compressed);
    } catch {
      if (mountedRef.current) {
        setCameraError('Hindi ma-process ang photo. Subukan ang ibang image file.');
      }
    } finally {
      e.target.value = '';
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  };

  const handleFlipCamera = () => {
    if (busy) return;
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    startCamera(next);
  };

  const handleConfirmCapture = () => {
    if (!previewUrl || busy || submitting) return;
    setSubmitting(true);
    onCapture(previewUrl);
  };

  return (
    <div className="absolute inset-0 z-[1300] bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="camera-modal-title"
        className="w-full max-w-md max-h-[92%] overflow-y-auto rounded-2xl bg-[#FFFDF8] border-2 border-[#D4BC96] shadow-2xl animate-pop-in"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#EFE3CF] border-b border-[#D4BC96]">
          <div className="flex items-center gap-2 min-w-0">
            <Camera className="w-4 h-4 text-[#9B4228] shrink-0" aria-hidden="true" />
            <h3 id="camera-modal-title" className="font-display font-bold text-base text-[#382B22] truncate">
              {title}
            </h3>
          </div>
          <button
            type="button"
            aria-label="Close camera modal"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-full hover:bg-black/10 text-[#382B22] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          {previewUrl ? (
            <div className="space-y-3">
              <div className="rounded-xl overflow-hidden border-4 border-white shadow-md bg-[#F3E9D8]">
                <img src={previewUrl} alt="Captured memory" className="w-full max-h-72 object-contain mx-auto" />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setSubmitting(false);
                    setPreviewUrl(null);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#D4BC96] text-sm font-semibold text-[#382B22] hover:bg-[#F6EFE2] cursor-pointer disabled:opacity-60"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  Retake / Pick Another
                </button>
                <button
                  type="button"
                  disabled={submitting || busy}
                  onClick={handleConfirmCapture}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#2F5233] text-white text-sm font-semibold hover:brightness-110 cursor-pointer disabled:opacity-60"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  Gamitin 'To!
                </button>
              </div>
            </div>
          ) : (
            <>
              {cameraActive ? (
                <div className="space-y-3">
                  <div className="relative rounded-xl overflow-hidden bg-black aspect-[4/3]">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleFlipCamera}
                      title="Switch Camera"
                      aria-label="Switch camera"
                      className="absolute top-2.5 right-2.5 p-2 rounded-full bg-black/55 text-white hover:bg-black/75 cursor-pointer disabled:opacity-50"
                    >
                      <SwitchCamera className="w-4 h-4" />
                    </button>
                  </div>
                  {cameraError && (
                    <p role="alert" className="text-xs text-[#8E2424] bg-[#FCEAE4] rounded-lg p-2.5 border border-[#F2C3B4]">
                      {cameraError}
                    </p>
                  )}
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={stopCamera}
                      className="px-3 py-2 rounded-xl border border-[#D4BC96] text-xs font-semibold text-[#5A473A] cursor-pointer disabled:opacity-50"
                    >
                      Cancel Camera
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSnapFromVideo}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#A84D33] text-white font-bold text-sm shadow-md hover:brightness-105 cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-4 h-4" aria-hidden="true" />
                      Snap Photo!
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border-2 border-dashed border-[#D4BC96] bg-[#FBF6EB] p-5 text-center space-y-3">
                  <p className="font-hand text-xl text-[#382B22]">
                    Kumuha ng live photo o pumili sa gallery!
                  </p>

                  {cameraError && (
                    <p role="alert" className="text-xs text-[#8E2424] bg-[#FCEAE4] rounded-lg p-2.5 border border-[#F2C3B4]">
                      {cameraError}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {/* Live webcam / browser camera */}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => startCamera(facingMode)}
                      className="inline-flex items-center justify-center gap-2 px-3 py-3 rounded-xl bg-[#A84D33] text-white text-sm font-semibold shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-60"
                    >
                      <Camera className="w-4 h-4" aria-hidden="true" />
                      Live Camera
                    </button>

                    {/* Native mobile camera capture */}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => nativeCamRef.current?.click()}
                      className="inline-flex items-center justify-center gap-2 px-3 py-3 rounded-xl bg-[#2F5233] text-white text-sm font-semibold shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-60"
                    >
                      <Camera className="w-4 h-4" aria-hidden="true" />
                      Phone Cam App
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white border border-[#D4BC96] text-[#382B22] text-sm font-semibold hover:bg-[#F3E9D8] cursor-pointer disabled:opacity-60"
                  >
                    {busy ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                        Processing photo...
                      </>
                    ) : (
                      <>
                        <ImagePlus className="w-4 h-4 text-[#9B4228]" aria-hidden="true" />
                        Upload from Gallery / Files
                      </>
                    )}
                  </button>
                </div>
              )}

              <input
                ref={nativeCamRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleFilePicked}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFilePicked}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
