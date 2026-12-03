import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  ImagePlus,
  ListPlus,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
} from 'lucide-react';
import { SAMPLE_POSES } from '../data/samplePoses';
import { computeHandTelemetry, TemporalFingerSmoother } from '../ml/fingerKinematics';
import {
  computeContainRect,
  exportAnnotatedSnapshot,
  renderHandTelemetryOverlay,
} from '../ml/handCanvasRenderer';
import { handEngine } from '../ml/mediapipeEngine';
import type {
  FrameTelemetry,
  HandTelemetry,
  InferenceConfig,
  SamplePreset,
  SourceMode,
} from '../types/vision';

interface ViewportStageProps {
  config: InferenceConfig;
  isCameraActive: boolean;
  onCameraStateChange: (active: boolean) => void;
  onFrameTelemetry: (frame: FrameTelemetry) => void;
  onEngineReady: (delegate: 'GPU' | 'CPU') => void;
  onCaptureSessionRecord: (frame: FrameTelemetry) => void;
  autoLogEnabled: boolean;
  onToggleAutoLog: () => void;
}

export function ViewportStage({
  config,
  isCameraActive,
  onCameraStateChange,
  onFrameTelemetry,
  onEngineReady,
  onCaptureSessionRecord,
  autoLogEnabled,
  onToggleAutoLog,
}: ViewportStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const smootherRef = useRef(new TemporalFingerSmoother());
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fpsWindowRef = useRef<number[]>([]);
  const lastVideoTimeRef = useRef<number>(-1);
  const latestTelemetryRef = useRef<FrameTelemetry | null>(null);
  const configRef = useRef(config);
  configRef.current = config;

  const [sourceMode, setSourceMode] = useState<SourceMode>('sample');
  const [activeSample, setActiveSample] = useState<SamplePreset>(SAMPLE_POSES[2]);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [isModelLoading, setIsModelLoading] = useState<boolean>(true);
  const [isInferringImage, setIsInferringImage] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [liveStats, setLiveStats] = useState<{
    totalFingers: number;
    hands: HandTelemetry[];
    latencyMs: number;
    fps: number;
    width: number;
    height: number;
  }>({
    totalFingers: 0,
    hands: [],
    latencyMs: 0,
    fps: 0,
    width: 0,
    height: 0,
  });

  // Sync canvas backing size with container
  const syncCanvasDimensions = useCallback(() => {
    const container = stageRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }, []);

  useEffect(() => {
    syncCanvasDimensions();
    const observer = new ResizeObserver(() => {
      syncCanvasDimensions();
    });
    if (stageRef.current) {
      observer.observe(stageRef.current);
    }
    return () => observer.disconnect();
  }, [syncCanvasDimensions]);

  // Initialize MediaPipe HandLandmarker once on mount
  useEffect(() => {
    let mounted = true;
    setIsModelLoading(true);
    handEngine
      .initialize(configRef.current)
      .then(({ delegate }) => {
        if (!mounted) return;
        setIsModelLoading(false);
        setEngineError(null);
        onEngineReady(delegate);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        setIsModelLoading(false);
        setEngineError(
          err instanceof Error ? err.message : 'Unable to initialize MediaPipe HandLandmarker.'
        );
      });

    return () => {
      mounted = false;
    };
  }, [onEngineReady]);

  const stopWebcamStream = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    lastVideoTimeRef.current = -1;
  }, []);

  const processHandLandmarkerResult = useCallback(
    (
      result: {
        landmarks: Array<Array<{ x: number; y: number; z: number }>>;
        worldLandmarks: Array<Array<{ x: number; y: number; z: number }>>;
        handedness: Array<Array<{ categoryName: string; score: number }>>;
      },
      latencyMs: number,
      mediaWidth: number,
      mediaHeight: number,
      mode: SourceMode,
      mirror: boolean
    ) => {
      const cfg = configRef.current;
      const hands: HandTelemetry[] = [];

      for (let i = 0; i < result.landmarks.length; i++) {
        const lm2d = result.landmarks[i];
        const lm3d = result.worldLandmarks?.[i] ?? [];
        const handedMeta = result.handedness?.[i]?.[0];
        const rawHandedness = handedMeta?.categoryName ?? 'Right';
        const confidence = handedMeta?.score ?? 0.9;

        const hand = computeHandTelemetry(i, lm2d, lm3d, rawHandedness, confidence, mirror);
        const smoothedCount =
          mode === 'webcam'
            ? smootherRef.current.pushAndGetMode(
                `${hand.handedness}-${i}`,
                hand.rawFingerCount,
                cfg.smoothingWindow
              )
            : hand.rawFingerCount;

        hand.fingerCount = smoothedCount;
        hands.push(hand);
      }

      const totalRawFingers = hands.reduce((sum, h) => sum + h.rawFingerCount, 0);
      const totalFingers = hands.reduce((sum, h) => sum + h.fingerCount, 0);

      // Compute rolling FPS
      const now = performance.now();
      let fps = 0;
      if (mode === 'webcam') {
        fpsWindowRef.current.push(now);
        while (fpsWindowRef.current.length > 0 && now - fpsWindowRef.current[0] > 1000) {
          fpsWindowRef.current.shift();
        }
        fps = fpsWindowRef.current.length;
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          syncCanvasDimensions();
          const rect = computeContainRect(canvas.width, canvas.height, mediaWidth, mediaHeight);
          renderHandTelemetryOverlay(
            ctx,
            canvas.width,
            canvas.height,
            rect,
            hands,
            cfg,
            mirror
          );
        }
      }

      const frame: FrameTelemetry = {
        timestamp: Date.now(),
        totalRawFingers,
        totalFingers,
        hands,
        inferenceLatencyMs: latencyMs,
        fps,
        sourceMode: mode,
        resolution: { width: mediaWidth, height: mediaHeight },
      };

      latestTelemetryRef.current = frame;
      setLiveStats({
        totalFingers,
        hands,
        latencyMs,
        fps,
        width: mediaWidth,
        height: mediaHeight,
      });
      onFrameTelemetry(frame);
    },
    [onFrameTelemetry, syncCanvasDimensions]
  );

  // Run static image inference when in sample/upload mode
  const runStaticImageInference = useCallback(async () => {
    const img = imageRef.current;
    if (!img || !img.complete || img.naturalWidth === 0 || isModelLoading) return;
    if (sourceMode === 'webcam') return;

    setIsInferringImage(true);
    try {
      const { result, latencyMs } = await handEngine.detectImage(img, configRef.current);
      processHandLandmarkerResult(
        result,
        latencyMs,
        img.naturalWidth,
        img.naturalHeight,
        sourceMode,
        false
      );
      setEngineError(null);
    } catch (err: unknown) {
      setEngineError(err instanceof Error ? err.message : 'Inference failed on image.');
    } finally {
      setIsInferringImage(false);
    }
  }, [isModelLoading, processHandLandmarkerResult, sourceMode]);

  // Re-run static image inference whenever config changes while viewing an image
  useEffect(() => {
    if (sourceMode !== 'webcam' && !isModelLoading) {
      void runStaticImageInference();
    }
  }, [config, sourceMode, activeSample, uploadedImageUrl, isModelLoading, runStaticImageInference]);

  // Start / Stop webcam based on isCameraActive prop
  useEffect(() => {
    if (!isCameraActive) {
      stopWebcamStream();
      if (sourceMode === 'webcam') {
        setSourceMode('sample');
      }
      return;
    }

    let cancelled = false;
    setSourceMode('webcam');
    setCameraError(null);
    smootherRef.current.clear();
    fpsWindowRef.current = [];

    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera API unavailable in this browser context. Use Sample Poses or Upload Image below.');
        onCameraStateChange(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: 'user',
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const loop = async () => {
          if (cancelled || !videoRef.current || !streamRef.current) return;
          const vid = videoRef.current;

          if (vid.readyState >= 2 && vid.currentTime !== lastVideoTimeRef.current) {
            lastVideoTimeRef.current = vid.currentTime;
            try {
              const out = await handEngine.detectVideoFrame(
                vid,
                performance.now(),
                configRef.current
              );
              if (out && !cancelled) {
                processHandLandmarkerResult(
                  out.result,
                  out.latencyMs,
                  vid.videoWidth,
                  vid.videoHeight,
                  'webcam',
                  configRef.current.mirrorFeed
                );
              }
            } catch {
              // Skip transient frame errors cleanly
            }
          }

          if (!cancelled) {
            rafRef.current = requestAnimationFrame(() => {
              void loop();
            });
          }
        };

        rafRef.current = requestAnimationFrame(() => {
          void loop();
        });
      } catch (err: unknown) {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Camera permission denied. Allow webcam access or test using Sample Poses below.'
            : 'Unable to access webcam device. Test real-time inference using Sample Poses or Upload Image below.';
        setCameraError(msg);
        onCameraStateChange(false);
        setSourceMode('sample');
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopWebcamStream();
    };
  }, [isCameraActive, onCameraStateChange, processHandLandmarkerResult, stopWebcamStream]);

  // Handle sample pose click
  const handleSelectSample = (sample: SamplePreset) => {
    setCameraError(null);
    if (isCameraActive) {
      onCameraStateChange(false);
    }
    setSourceMode('sample');
    setActiveSample(sample);
  };

  // Handle user file upload
  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    if (isCameraActive) {
      onCameraStateChange(false);
    }
    const objectUrl = URL.createObjectURL(file);
    setUploadedImageUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return objectUrl;
    });
    setSourceMode('upload');
    event.target.value = '';
  };

  const handleCaptureSnapshot = () => {
    const canvas = canvasRef.current;
    const sourceEl = sourceMode === 'webcam' ? videoRef.current : imageRef.current;
    if (!canvas || !sourceEl) return;

    const dataUrl = exportAnnotatedSnapshot(
      sourceEl,
      canvas,
      liveStats.totalFingers,
      liveStats.latencyMs,
      liveStats.hands,
      sourceMode === 'webcam' ? config.mirrorFeed : false
    );
    if (!dataUrl) return;

    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `phalanxvision-${liveStats.totalFingers}fingers-${Date.now()}.png`;
    link.click();
  };

  const handleToggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial in restricted iframes
    }
  };

  const activeImageSrc =
    sourceMode === 'upload' && uploadedImageUrl ? uploadedImageUrl : activeSample.imageSrc;

  const leftHand = liveStats.hands.find((h) => h.handedness === 'Left');
  const rightHand = liveStats.hands.find((h) => h.handedness === 'Right');
  const primaryGesture =
    liveStats.hands.length === 0
      ? 'No hand detected'
      : liveStats.hands.length === 2
        ? liveStats.totalFingers === 10
          ? 'Ten-Finger Spread'
          : `${leftHand?.gestureLabel ?? 'Hand'} + ${rightHand?.gestureLabel ?? 'Hand'}`
        : liveStats.hands[0].gestureLabel;

  return (
    <div className="flex flex-col gap-3">
      {/* Main Media + Canvas Stage */}
      <div
        ref={stageRef}
        className="relative aspect-[16/10] w-full overflow-hidden rounded-md border border-slate-800 bg-[#05070B]"
      >
        {/* Live Webcam Video */}
        <video
          ref={videoRef}
          playsInline
          muted
          className={`h-full w-full object-contain ${
            sourceMode === 'webcam' ? 'block' : 'hidden'
          } ${config.mirrorFeed ? '-scale-x-100' : ''}`}
        />

        {/* Sample / Uploaded Image */}
        {sourceMode !== 'webcam' && (
          <img
            ref={imageRef}
            src={activeImageSrc}
            alt={sourceMode === 'sample' ? activeSample.description : 'Uploaded hand frame'}
            referrerPolicy="no-referrer"
            onLoad={() => {
              void runStaticImageInference();
            }}
            className="h-full w-full object-contain"
          />
        )}

        {/* Synchronized Skeleton Overlay Canvas */}
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full cursor-crosshair"
        />

        {/* Top Scrim for HUD Legibility */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#07090E]/90 via-[#07090E]/45 to-transparent"
        />

        {/* Top-Left Telemetry Readout */}
        <div className="absolute left-4 top-4 flex flex-col gap-1">
          <div className="flex items-center gap-2 font-mono text-xs">
            {sourceMode === 'webcam' && isCameraActive ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-400">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" aria-hidden="true" />
                LIVE STREAM
              </span>
            ) : (
              <span className="font-semibold text-amber-400">STATIC FRAME</span>
            )}
            <span className="text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-300 tabular-nums">
              {liveStats.latencyMs > 0 ? `${liveStats.latencyMs.toFixed(1)} ms` : '0.0 ms'}
            </span>
            {sourceMode === 'webcam' && (
              <>
                <span className="text-slate-500" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-300 tabular-nums">{liveStats.fps} FPS</span>
              </>
            )}
          </div>
          <div className="font-mono text-[11px] text-slate-400 tabular-nums">
            {liveStats.width > 0 ? `${liveStats.width} × ${liveStats.height} px` : 'Initializing'} ·{' '}
            {liveStats.hands.length} {liveStats.hands.length === 1 ? 'hand' : 'hands'}
          </div>
        </div>

        {/* Top-Right Dominant Finger Count HUD */}
        <div className="absolute right-4 top-3 rounded-sm border border-slate-800/90 bg-[#07090E]/85 px-4 py-2.5 text-right backdrop-blur-xs">
          <div className="text-[11px] font-medium tracking-wide text-slate-400">
            Total Fingers Detected
          </div>
          <div className="mt-0.5 flex items-baseline justify-end gap-2">
            <span className="font-mono text-4xl font-bold leading-none text-cyan-400 tabular-nums sm:text-5xl">
              {liveStats.totalFingers}
            </span>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              / {config.maxHands * 5}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-end gap-2 font-mono text-[11px] text-slate-300 tabular-nums">
            <span>{primaryGesture}</span>
            {liveStats.hands.length > 0 && (
              <>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span>
                  L:{leftHand ? leftHand.fingerCount : '—'} R:
                  {rightHand ? rightHand.fingerCount : '—'}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Loading Overlay */}
        {(isModelLoading || isInferringImage) && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#07090E]/75">
            <div className="flex items-center gap-2.5 rounded-sm border border-slate-700 bg-[#0D1119] px-4 py-2.5 text-xs font-medium text-slate-200">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400" aria-hidden="true" />
              <span>
                {isModelLoading
                  ? 'Loading MediaPipe 21-point HandLandmarker WASM...'
                  : 'Running 3D landmark inference...'}
              </span>
            </div>
          </div>
        )}

        {/* Bottom Scrim & Action Controls */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#07090E]/90 to-transparent"
        />

        <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-300">
            {sourceMode === 'webcam'
              ? 'Real-time multi-hand inference active'
              : sourceMode === 'sample'
                ? activeSample.description
                : 'Custom uploaded frame · MediaPipe inference'}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (latestTelemetryRef.current) {
                  onCaptureSessionRecord(latestTelemetryRef.current);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-sm border border-slate-700 bg-[#0D1119]/90 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/60 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Log Frame</span>
            </button>

            <button
              type="button"
              onClick={onToggleAutoLog}
              className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                autoLogEnabled
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-[#0D1119]/90 text-slate-300 hover:border-slate-600'
              }`}
            >
              <span>{autoLogEnabled ? 'Auto-Log: On' : 'Auto-Log: Off'}</span>
            </button>

            <button
              type="button"
              onClick={handleCaptureSnapshot}
              className="inline-flex items-center gap-1.5 rounded-sm border border-slate-700 bg-[#0D1119]/90 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/60 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Snapshot</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Viewport'}
              className="inline-flex items-center justify-center rounded-sm border border-slate-700 bg-[#0D1119]/90 p-1.5 text-slate-300 hover:border-slate-500 hover:text-slate-100 transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Camera / Engine Error Alert */}
      {(cameraError || engineError) && (
        <div
          role="alert"
          className="rounded-sm border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
        >
          {cameraError ?? engineError}
        </div>
      )}

      {/* Input Source Bar (Webcam / Sample Poses / Upload Image) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-800 bg-[#0D1119] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-medium text-slate-400">Input Source</span>

          <button
            type="button"
            onClick={() => onCameraStateChange(!isCameraActive)}
            className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              sourceMode === 'webcam' && isCameraActive
                ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 hover:text-slate-100'
            }`}
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Live Webcam</span>
          </button>

          {SAMPLE_POSES.map((sample) => {
            const active = sourceMode === 'sample' && activeSample.id === sample.id;
            return (
              <button
                key={sample.id}
                type="button"
                onClick={() => handleSelectSample(sample)}
                className={`rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                    : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 hover:text-slate-100'
                }`}
              >
                Sample: {sample.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              sourceMode === 'upload'
                ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700 hover:text-slate-100'
            }`}
          >
            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Upload Image</span>
          </button>

          {sourceMode !== 'webcam' && (
            <button
              type="button"
              onClick={() => void runStaticImageInference()}
              title="Re-run inference on current frame"
              className="inline-flex items-center gap-1.5 rounded-sm border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Re-Infer</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
