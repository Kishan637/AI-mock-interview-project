import { useEffect, useRef, useState } from 'react';
import { Camera, Eye, Loader2, Sparkles, VideoOff } from 'lucide-react';
import type { FaceCommunicationAnalysis } from '../types';

interface FaceDetectorLike {
  detect: (
    image: HTMLVideoElement | HTMLCanvasElement
  ) => Promise<Array<{ boundingBox: { x: number; y: number; width: number; height: number } }>>;
}

interface FaceCommunicationPanelProps {
  enabled: boolean;
  answerWordCount: number;
  questionSeconds: number;
  onSnapshotReadyChange: (captureFn: (() => string | null) | null) => void;
  onRequestLiveCheck: (snapshotBase64: string) => Promise<FaceCommunicationAnalysis | null>;
}

export function FaceCommunicationPanel({
  enabled,
  answerWordCount,
  questionSeconds,
  onSnapshotReadyChange,
  onRequestLiveCheck,
}: FaceCommunicationPanelProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lightingLabel, setLightingLabel] = useState<'Balanced' | 'Dim' | 'Bright' | '—'>('—');
  const [framingLabel, setFramingLabel] = useState<string>('Camera off');
  const [checkingPresence, setCheckingPresence] = useState(false);
  const [liveFeedback, setLiveFeedback] = useState<FaceCommunicationAnalysis | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setLightingLabel('—');
    setFramingLabel('Camera off');
    onSnapshotReadyChange(null);
  }

  function captureSnapshot(): string | null {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !cameraActive || video.readyState < 2) return null;

    const targetW = 480;
    const ratio = video.videoHeight && video.videoWidth ? video.videoHeight / video.videoWidth : 0.75;
    const targetH = Math.round(targetW * ratio);
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, targetW, targetH);
    return canvas.toDataURL('image/jpeg', 0.72);
  }

  async function startCamera() {
    if (!enabled) return;
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported in this browser environment.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraActive(true);
      setFramingLabel('Active');
    } catch {
      setCameraError(
        'Camera permission was denied or no webcam was detected. You can still complete the interview using voice or text.'
      );
      stopCamera();
    }
  }

  useEffect(() => {
    if (cameraActive) {
      onSnapshotReadyChange(() => captureSnapshot());
    } else {
      onSnapshotReadyChange(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive]);

  // Periodic local frame lighting + FaceDetector check
  useEffect(() => {
    if (!cameraActive) return;

    const win = window as unknown as {
      FaceDetector?: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => FaceDetectorLike;
    };
    const detector = win.FaceDetector ? new win.FaceDetector({ fastMode: true, maxDetectedFaces: 1 }) : null;

    const timer = window.setInterval(async () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;

      const sampleW = 160;
      const sampleH = 120;
      canvas.width = sampleW;
      canvas.height = sampleH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, sampleW, sampleH);
      const imgData = ctx.getImageData(0, 0, sampleW, sampleH).data;

      let lumaSum = 0;
      for (let i = 0; i < imgData.length; i += 16) {
        lumaSum += 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
      }
      const avgLuma = lumaSum / (imgData.length / 16);
      if (avgLuma < 58) setLightingLabel('Dim');
      else if (avgLuma > 210) setLightingLabel('Bright');
      else setLightingLabel('Balanced');

      if (detector) {
        try {
          const faces = await detector.detect(video);
          if (faces.length === 0) {
            setFramingLabel('Face not centered');
          } else {
            const box = faces[0].boundingBox;
            const vw = video.videoWidth || 640;
            const centerOffset = Math.abs(box.x + box.width / 2 - vw / 2) / vw;
            setFramingLabel(centerOffset < 0.18 ? 'Centered' : 'Adjust center');
          }
        } catch {
          setFramingLabel('Live feed ready');
        }
      } else {
        setFramingLabel('Live feed ready');
      }
    }, 1400);

    return () => window.clearInterval(timer);
  }, [cameraActive]);

  // Cleanup camera stream on unmount or disable
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (!enabled && cameraActive) {
      stopCamera();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  async function handleRunLiveCheck() {
    const snap = captureSnapshot();
    if (!snap) return;
    setCameraError(null);
    setCheckingPresence(true);
    try {
      const result = await onRequestLiveCheck(snap);
      if (result) {
        setLiveFeedback(result);
      }
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Unable to analyze camera presence.');
    } finally {
      setCheckingPresence(false);
    }
  }

  if (!enabled) {
    return null;
  }

  const wpm =
    questionSeconds >= 5 && answerWordCount > 0
      ? Math.round((answerWordCount / questionSeconds) * 60)
      : null;

  return (
    <div className="border border-slate-200 rounded-xl bg-slate-50 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Face-to-Face Communication Camera
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Practice eye contact, camera framing, and composure. Submitting an answer while camera
            is active includes AI visual presence feedback.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {cameraActive && (
            <button
              type="button"
              disabled={checkingPresence}
              onClick={handleRunLiveCheck}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {checkingPresence ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {checkingPresence ? 'Checking Frame...' : 'Check Camera Presence'}
            </button>
          )}

          {!cameraActive ? (
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              Enable Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <VideoOff className="w-3.5 h-3.5" />
              Turn Off Camera
            </button>
          )}
        </div>
      </div>

      {cameraError && (
        <div
          role="alert"
          className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs font-medium text-amber-900"
        >
          {cameraError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5 relative rounded-lg overflow-hidden bg-slate-900 border border-slate-300 aspect-video flex items-center justify-center">
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className={`w-full h-full object-cover scale-x-[-1] transition-opacity duration-200 ${
              cameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'
            }`}
          />
          {cameraActive ? (
            <div className="pointer-events-none absolute inset-4 border border-dashed border-white/35 rounded-lg flex items-start justify-center">
              <span className="mt-1 px-2 py-0.5 text-[10px] font-mono bg-slate-950/60 text-white rounded">
                Eye-line guide
              </span>
            </div>
          ) : (
            <div className="relative z-10 text-center p-4">
              <Eye className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
              <p className="text-xs font-medium text-slate-300">Camera preview is off</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Enable camera for eye-contact & framing coaching
              </p>
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        <div className="lg:col-span-7 flex flex-col justify-between gap-3">
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-white border border-slate-200">
              <span className="text-slate-500 block">Framing</span>
              <span className="font-semibold text-slate-900 mt-0.5 block">{framingLabel}</span>
            </div>
            <div className="p-3 rounded-lg bg-white border border-slate-200">
              <span className="text-slate-500 block">Lighting</span>
              <span className="font-semibold text-slate-900 mt-0.5 block">{lightingLabel}</span>
            </div>
            <div className="p-3 rounded-lg bg-white border border-slate-200">
              <span className="text-slate-500 block">Draft Pace</span>
              <span className="font-mono font-semibold text-slate-900 mt-0.5 block tabular-nums">
                {wpm !== null ? `${wpm} WPM` : '—'}
              </span>
            </div>
          </div>

          {liveFeedback ? (
            <div className="p-3.5 rounded-lg bg-white border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-slate-900">
                  Live Camera Presence Snapshot
                </p>
                <p className="font-mono text-sm font-bold text-blue-700 tabular-nums">
                  {liveFeedback.overallPresenceScore}%
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums text-slate-700">
                <span>Eye Contact: {liveFeedback.eyeContactScore}%</span>
                <span>Framing: {liveFeedback.postureAndFramingScore}%</span>
                <span>Composure: {liveFeedback.facialComposureScore}%</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {liveFeedback.communicationCoaching}
              </p>
              {liveFeedback.visualObservations.length > 0 && (
                <ul className="space-y-1 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                  {liveFeedback.visualObservations.map((obs, idx) => (
                    <li key={idx}>• {obs}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="p-3.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-600 leading-relaxed">
              Position your camera at eye level with balanced front lighting. Click{' '}
              <span className="font-semibold text-slate-900">Check Camera Presence</span> to
              preview AI visual coaching before submitting your response.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
