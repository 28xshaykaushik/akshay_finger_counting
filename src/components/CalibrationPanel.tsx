import { RotateCcw } from 'lucide-react';
import type { InferenceConfig } from '../types/vision';

interface CalibrationPanelProps {
  config: InferenceConfig;
  onChange: (next: InferenceConfig) => void;
  onReset: () => void;
  delegate: 'GPU' | 'CPU';
  modelReady: boolean;
}

interface ToggleRowProps {
  id: string;
  label: string;
  checked: boolean;
  onToggle: () => void;
}

function ToggleRow({ id, label, checked, onToggle }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between py-2">
      <label htmlFor={id} className="text-xs font-medium text-slate-300 cursor-pointer select-none">
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-sm border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
          checked
            ? 'border-cyan-500/60 bg-cyan-500/20'
            : 'border-slate-700 bg-slate-900'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-xs transition-transform ${
            checked ? 'translate-x-4 bg-cyan-400' : 'translate-x-0.5 bg-slate-500'
          }`}
        />
      </button>
    </div>
  );
}

export function CalibrationPanel({
  config,
  onChange,
  onReset,
  delegate,
  modelReady,
}: CalibrationPanelProps) {
  const updateField = <K extends keyof InferenceConfig>(key: K, value: InferenceConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  return (
    <aside className="flex flex-col gap-5 rounded-md border border-slate-800 bg-[#0D1119] p-4">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Model Calibration</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {modelReady ? `MediaPipe HandLandmarker · ${delegate}` : 'Initializing runtime'}
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          title="Reset parameters"
          className="inline-flex items-center gap-1.5 rounded-sm border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {/* Max Hands selector */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">Max Tracked Hands</span>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {config.maxHands === 2 ? 'Up to 10 fingers' : 'Up to 5 fingers'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1 rounded-sm border border-slate-800 bg-slate-950 p-1">
          {([1, 2] as const).map((count) => {
            const active = config.maxHands === count;
            return (
              <button
                key={count}
                type="button"
                onClick={() => updateField('maxHands', count)}
                className={`rounded-xs py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {count} {count === 1 ? 'Hand' : 'Hands'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sliders */}
      <div className="space-y-4 border-t border-slate-800/80 pt-4">
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="det-conf" className="text-xs font-medium text-slate-300">
              Detection Confidence
            </label>
            <span className="font-mono text-xs font-semibold text-cyan-400 tabular-nums">
              {config.minDetectionConfidence.toFixed(2)}
            </span>
          </div>
          <input
            id="det-conf"
            type="range"
            min={0.3}
            max={0.95}
            step={0.05}
            value={config.minDetectionConfidence}
            onChange={(e) => updateField('minDetectionConfidence', parseFloat(e.target.value))}
            className="precision-slider w-full"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="trk-conf" className="text-xs font-medium text-slate-300">
              Tracking Confidence
            </label>
            <span className="font-mono text-xs font-semibold text-cyan-400 tabular-nums">
              {config.minTrackingConfidence.toFixed(2)}
            </span>
          </div>
          <input
            id="trk-conf"
            type="range"
            min={0.3}
            max={0.95}
            step={0.05}
            value={config.minTrackingConfidence}
            onChange={(e) => updateField('minTrackingConfidence', parseFloat(e.target.value))}
            className="precision-slider w-full"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="smooth-win" className="text-xs font-medium text-slate-300">
              Temporal Smoothing
            </label>
            <span className="font-mono text-xs font-semibold text-amber-400 tabular-nums">
              {config.smoothingWindow} {config.smoothingWindow === 1 ? 'frame' : 'frames'}
            </span>
          </div>
          <input
            id="smooth-win"
            type="range"
            min={1}
            max={9}
            step={1}
            value={config.smoothingWindow}
            onChange={(e) => updateField('smoothingWindow', parseInt(e.target.value, 10))}
            className="precision-slider w-full"
          />
        </div>
      </div>

      {/* Overlay layers */}
      <div className="border-t border-slate-800/80 pt-3">
        <h3 className="mb-1 text-xs font-semibold text-slate-200">Overlay Layers</h3>
        <div className="divide-y divide-slate-800/60">
          <ToggleRow
            id="toggle-skeleton"
            label="21-Point Skeletal Mesh"
            checked={config.showSkeleton}
            onToggle={() => updateField('showSkeleton', !config.showSkeleton)}
          />
          <ToggleRow
            id="toggle-bbox"
            label="Bounding Box & Handedness"
            checked={config.showBoundingBox}
            onToggle={() => updateField('showBoundingBox', !config.showBoundingBox)}
          />
          <ToggleRow
            id="toggle-vectors"
            label="Extension Ray Vectors"
            checked={config.showVectors}
            onToggle={() => updateField('showVectors', !config.showVectors)}
          />
          <ToggleRow
            id="toggle-indices"
            label="Landmark Indices (0–20)"
            checked={config.showIndices}
            onToggle={() => updateField('showIndices', !config.showIndices)}
          />
          <ToggleRow
            id="toggle-depth"
            label="Z-Depth Thermal Scale"
            checked={config.showDepthColor}
            onToggle={() => updateField('showDepthColor', !config.showDepthColor)}
          />
          <ToggleRow
            id="toggle-mirror"
            label="Mirror Webcam Feed"
            checked={config.mirrorFeed}
            onToggle={() => updateField('mirrorFeed', !config.mirrorFeed)}
          />
        </div>
      </div>
    </aside>
  );
}
