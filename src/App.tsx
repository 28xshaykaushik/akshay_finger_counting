import { useCallback, useRef, useState } from 'react';
import { AnalyticsView } from './components/AnalyticsView';
import { ArchitectureView } from './components/ArchitectureView';
import { CalibrationPanel } from './components/CalibrationPanel';
import { FingerMatrix } from './components/FingerMatrix';
import { KinematicsView } from './components/KinematicsView';
import { LandmarkProjection } from './components/LandmarkProjection';
import { type AppTab, TopBar } from './components/TopBar';
import { ViewportStage } from './components/ViewportStage';
import type {
  FrameTelemetry,
  HistoryPoint,
  InferenceConfig,
  SessionRecord,
} from './types/vision';

const DEFAULT_CONFIG: InferenceConfig = {
  maxHands: 2,
  minDetectionConfidence: 0.6,
  minPresenceConfidence: 0.6,
  minTrackingConfidence: 0.55,
  smoothingWindow: 4,
  mirrorFeed: true,
  showSkeleton: true,
  showIndices: false,
  showVectors: true,
  showBoundingBox: true,
  showDepthColor: false,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('studio');
  const [config, setConfig] = useState<InferenceConfig>(DEFAULT_CONFIG);
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [modelReady, setModelReady] = useState<boolean>(false);
  const [delegate, setDelegate] = useState<'GPU' | 'CPU'>('GPU');
  const [latestFrame, setLatestFrame] = useState<FrameTelemetry | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [records, setRecords] = useState<SessionRecord[]>([]);
  const [autoLogEnabled, setAutoLogEnabled] = useState<boolean>(false);
  const [peakFps, setPeakFps] = useState<number>(0);

  const lastAutoLogRef = useRef<{ time: number; count: number }>({ time: 0, count: -1 });
  const autoLogRef = useRef(autoLogEnabled);
  autoLogRef.current = autoLogEnabled;

  const appendSessionRecord = useCallback((frame: FrameTelemetry) => {
    const left = frame.hands.find((h) => h.handedness === 'Left');
    const right = frame.hands.find((h) => h.handedness === 'Right');
    const avgConfidence =
      frame.hands.length > 0
        ? frame.hands.reduce((acc, h) => acc + h.confidence, 0) / frame.hands.length
        : 0;
    const gesture =
      frame.hands.length === 0
        ? 'No hand detected'
        : frame.hands.map((h) => `${h.handedness}: ${h.gestureLabel}`).join(' · ');

    const record: SessionRecord = {
      id: `${frame.timestamp}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: frame.timestamp,
      totalFingers: frame.totalFingers,
      leftFingers: left ? left.fingerCount : null,
      rightFingers: right ? right.fingerCount : null,
      handsDetected: frame.hands.length,
      gesture,
      latencyMs: frame.inferenceLatencyMs,
      confidence: avgConfidence,
      sourceMode: frame.sourceMode,
    };

    setRecords((prev) => [record, ...prev].slice(0, 500));
  }, []);

  const handleFrameTelemetry = useCallback(
    (frame: FrameTelemetry) => {
      setLatestFrame(frame);
      if (frame.fps > 0) {
        setPeakFps((prev) => (frame.fps > prev ? frame.fps : prev));
      }

      setHistory((prev) => {
        const next: HistoryPoint = {
          timestamp: frame.timestamp,
          totalFingers: frame.totalFingers,
          latencyMs: frame.inferenceLatencyMs,
          handsDetected: frame.hands.length,
        };
        return [...prev.slice(-59), next];
      });

      if (autoLogRef.current) {
        const now = frame.timestamp;
        const countChanged = frame.totalFingers !== lastAutoLogRef.current.count;
        const elapsed = now - lastAutoLogRef.current.time;
        if ((countChanged && elapsed > 200) || elapsed > 1200) {
          lastAutoLogRef.current = { time: now, count: frame.totalFingers };
          appendSessionRecord(frame);
        }
      }
    },
    [appendSessionRecord]
  );

  const handleEngineReady = useCallback((activeDelegate: 'GPU' | 'CPU') => {
    setDelegate(activeDelegate);
    setModelReady(true);
  }, []);

  const activeHands = latestFrame?.hands ?? [];

  return (
    <div className="flex min-h-screen flex-col bg-[#07090E] text-slate-100">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        isCameraActive={isCameraActive}
        onToggleCamera={() => {
          setActiveTab('studio');
          setIsCameraActive((prev) => !prev);
        }}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        {activeTab === 'studio' && (
          <div className="space-y-5">
            {/* Concise Studio Header */}
            <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-100 sm:text-2xl">
                  Real-Time Hand Landmark & Finger Counter
                </h1>
                <p className="mt-1 text-xs text-slate-400 sm:text-sm">
                  On-device 21-point 3D skeletal inference · Multi-hand 0–10 digit counting · 3D
                  vector kinematics
                </p>
              </div>
              <div className="flex items-center gap-3 font-mono text-xs text-slate-400 tabular-nums">
                <span>Runtime: {delegate}</span>
                <span aria-hidden="true">·</span>
                <span>Logged: {records.length}</span>
              </div>
            </div>

            {/* 3-Column Precision Workbench */}
            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              {/* Left Calibration Rail */}
              <div className="lg:col-span-4 xl:col-span-3">
                <CalibrationPanel
                  config={config}
                  onChange={setConfig}
                  onReset={() => setConfig(DEFAULT_CONFIG)}
                  delegate={delegate}
                  modelReady={modelReady}
                />
              </div>

              {/* Center Focal Stage + Per-Digit Matrix */}
              <div className="space-y-5 lg:col-span-8 xl:col-span-6">
                <ViewportStage
                  config={config}
                  isCameraActive={isCameraActive}
                  onCameraStateChange={setIsCameraActive}
                  onFrameTelemetry={handleFrameTelemetry}
                  onEngineReady={handleEngineReady}
                  onCaptureSessionRecord={appendSessionRecord}
                  autoLogEnabled={autoLogEnabled}
                  onToggleAutoLog={() => setAutoLogEnabled((prev) => !prev)}
                />

                <FingerMatrix hands={activeHands} history={history} />
              </div>

              {/* Right 3D World Projection + Quick Summary */}
              <div className="space-y-5 lg:col-span-12 xl:col-span-3">
                <LandmarkProjection hand={activeHands[0] ?? null} />

                <section className="rounded-md border border-slate-800 bg-[#0D1119] p-4">
                  <h2 className="text-sm font-semibold text-slate-100">Session Summary</h2>
                  <div className="mt-3 divide-y divide-slate-800/70 text-xs">
                    <div className="flex items-center justify-between py-2">
                      <span className="text-slate-400">Raw Frame Count</span>
                      <span className="font-mono font-semibold text-slate-200 tabular-nums">
                        {latestFrame?.totalRawFingers ?? 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="text-slate-400">Smoothed Count</span>
                      <span className="font-mono font-semibold text-cyan-400 tabular-nums">
                        {latestFrame?.totalFingers ?? 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="text-slate-400">Inference Latency</span>
                      <span className="font-mono text-amber-400 tabular-nums">
                        {latestFrame ? `${latestFrame.inferenceLatencyMs.toFixed(1)} ms` : '0.0 ms'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="text-slate-400">Peak Stream FPS</span>
                      <span className="font-mono text-slate-200 tabular-nums">{peakFps} FPS</span>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'kinematics' && <KinematicsView hands={activeHands} />}

        {activeTab === 'analytics' && (
          <AnalyticsView
            records={records}
            onClearRecords={() => setRecords([])}
            peakFps={peakFps}
          />
        )}

        {activeTab === 'architecture' && <ArchitectureView delegate={delegate} />}
      </main>

      <footer className="border-t border-slate-800/80 bg-[#07090E] px-6 py-4">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>PhalanxVision · Real-Time Multi-Hand Computer Vision Studio</span>
          <span>On-device MediaPipe HandLandmarker inference · Zero server video upload</span>
        </div>
      </footer>
    </div>
  );
}
