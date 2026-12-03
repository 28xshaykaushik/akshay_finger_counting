import { useState } from 'react';

interface PipelineStage {
  index: string;
  title: string;
  summary: string;
  specs: Array<{ label: string; value: string }>;
  detail: string;
}

const PIPELINE_STAGES: PipelineStage[] = [
  {
    index: '01',
    title: 'Palm Detection (BlazePalm SSD)',
    summary:
      'Single-shot palm bounding box detector tuned for oriented hands and occlusion resilience.',
    specs: [
      { label: 'Backbone', value: 'Lightweight Feature Pyramid' },
      { label: 'Target', value: 'Oriented Palm Bounding Box' },
      { label: 'Execution', value: 'WebGL GPU / WASM SIMD' },
    ],
    detail:
      'Rather than detecting fingers directly (which vary wildly in aspect ratio), the first stage localizes the rigid palm region using oriented anchors. This yields scale and rotation normalization before landmark regression.',
  },
  {
    index: '02',
    title: '21-Point 3D Landmark Regression',
    summary:
      'Direct coordinate regression producing 21 normalized image coordinates and 21 metric 3D world landmarks.',
    specs: [
      { label: 'Output Tensor', value: '21 × (x, y, z) × N hands' },
      { label: 'World Scale', value: 'Metric meters (palm origin)' },
      { label: 'Handedness', value: 'Binary Left/Right classifier' },
    ],
    detail:
      'Operates inside the cropped palm ROI to regress 21 anatomical joints from Wrist (0) to Fingertips (4, 8, 12, 16, 20), alongside a handedness probability score and presence confidence.',
  },
  {
    index: '03',
    title: '3D Vector Kinematic Classifier',
    summary:
      'Rotation-invariant geometric classifier computing interior joint angles and palm-normalized reach ratios.',
    specs: [
      { label: 'Index–Pinky', value: 'PIP & DIP 3D Cosine Angles' },
      { label: 'Thumb', value: 'IP/MCP Angle + Pinky-MCP Abduction' },
      { label: 'Max Capacity', value: '10 Fingers (Dual-Hand)' },
    ],
    detail:
      'Naive tutorials fail when hands tilt because they check tip.y < pip.y. PhalanxVision evaluates 3D vector dot products at PIP/DIP joints combined with palm-scale normalized reach ratios, remaining accurate across arbitrary hand tilts.',
  },
  {
    index: '04',
    title: 'Temporal Majority-Vote Filter',
    summary:
      'Configurable sliding-window mode filter eliminating single-frame boundary oscillation.',
    specs: [
      { label: 'Window Size', value: '1 – 9 Frames (User Tunable)' },
      { label: 'Algorithm', value: 'Per-Hand Sliding Ring Mode' },
      { label: 'Overhead', value: '< 0.05 ms / frame' },
    ],
    detail:
      'Maintains an independent ring buffer per tracked hand slot and outputs the statistical mode over the last N frames, delivering stable finger counts without noticeable lag.',
  },
];

export function ArchitectureView({ delegate }: { delegate: 'GPU' | 'CPU' }) {
  const [selectedStage, setSelectedStage] = useState<string>('01');
  const active = PIPELINE_STAGES.find((s) => s.index === selectedStage) ?? PIPELINE_STAGES[0];

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-100">
          ML Inference Pipeline Architecture
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">
          Client-side zero-server-latency computer vision stack running on MediaPipe Tasks Vision
          WASM ({delegate} delegate) and 3D vector kinematics.
        </p>
      </div>

      {/* Interactive 4-Stage Pipeline Selector */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {PIPELINE_STAGES.map((stage) => {
          const isSelected = stage.index === selectedStage;
          return (
            <button
              key={stage.index}
              type="button"
              onClick={() => setSelectedStage(stage.index)}
              className={`rounded-md border p-4 text-left transition-colors ${
                isSelected
                  ? 'border-cyan-500/60 bg-cyan-500/10'
                  : 'border-slate-800 bg-[#0D1119] hover:border-slate-700'
              }`}
            >
              <div className="font-mono text-xs font-semibold text-cyan-400">
                Stage {stage.index}
              </div>
              <div className="mt-1.5 text-sm font-semibold text-slate-100">{stage.title}</div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{stage.summary}</p>
            </button>
          );
        })}
      </div>

      {/* Selected Stage Deep-Dive */}
      <div className="grid grid-cols-1 gap-6 rounded-md border border-slate-800 bg-[#0D1119] p-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <div className="font-mono text-xs text-cyan-400">Stage {active.index} Specification</div>
          <h2 className="text-xl font-bold text-slate-100">{active.title}</h2>
          <p className="text-sm leading-relaxed text-slate-300">{active.detail}</p>
        </div>

        <div className="space-y-2.5 border-t border-slate-800 pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
          <div className="text-xs font-semibold text-slate-200">Technical Parameters</div>
          <div className="divide-y divide-slate-800/80">
            {active.specs.map((spec) => (
              <div key={spec.label} className="flex items-center justify-between py-2 text-xs">
                <span className="text-slate-400">{spec.label}</span>
                <span className="font-mono font-medium text-slate-100">{spec.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* System Summary Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-md border border-slate-800 bg-[#0D1119] p-4">
          <div className="text-xs font-medium text-slate-400">Inference Runtime</div>
          <div className="mt-1 text-sm font-semibold text-slate-100">
            MediaPipe Tasks Vision (WASM + WebGL)
          </div>
          <p className="mt-1 text-xs text-slate-400">
            All video frames remain strictly on-device; zero raw camera frames leave the browser.
          </p>
        </div>
        <div className="rounded-md border border-slate-800 bg-[#0D1119] p-4">
          <div className="text-xs font-medium text-slate-400">Multi-Hand Counting</div>
          <div className="mt-1 text-sm font-semibold text-slate-100">
            Simultaneous 0–10 Digit Aggregation
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Tracks Left and Right hands independently with automatic mirrored-selfie handedness
            correction.
          </p>
        </div>
        <div className="rounded-md border border-slate-800 bg-[#0D1119] p-4">
          <div className="text-xs font-medium text-slate-400">Export & Reproducibility</div>
          <div className="mt-1 text-sm font-semibold text-slate-100">
            Annotated PNG + CSV / JSON Telemetry
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Download frame captures with skeletal overlays or export structured session logs for
            downstream analysis.
          </p>
        </div>
      </div>
    </div>
  );
}
