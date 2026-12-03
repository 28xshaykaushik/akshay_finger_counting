import { useState } from 'react';
import { HAND_CONNECTIONS, LANDMARK_NAMES } from '../ml/fingerKinematics';
import type { HandTelemetry } from '../types/vision';

interface LandmarkProjectionProps {
  hand: HandTelemetry | null;
}

type PlaneMode = 'XY' | 'XZ' | 'YZ';

export function LandmarkProjection({ hand }: LandmarkProjectionProps) {
  const [plane, setPlane] = useState<PlaneMode>('XY');
  const [selectedIdx, setSelectedIdx] = useState<number>(8); // Index Tip default

  const pts = hand?.worldLandmarks ?? [];
  const hasPts = pts.length === 21;

  const project = (x: number, y: number, z: number): { u: number; v: number } => {
    // World landmarks are ~ [-0.12, 0.12] meters around palm origin
    const scale = 720;
    const cx = 130;
    const cy = 120;
    if (plane === 'XY') {
      return { u: cx + x * scale, v: cy + y * scale };
    }
    if (plane === 'XZ') {
      return { u: cx + x * scale, v: cy + z * scale };
    }
    return { u: cx + z * scale, v: cy + y * scale };
  };

  const selectedPt = hasPts ? pts[selectedIdx] : null;

  return (
    <section className="flex flex-col gap-4 rounded-md border border-slate-800 bg-[#0D1119] p-4">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">3D World Projection</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Metric palm-centered coordinates (m)
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-sm border border-slate-800 bg-slate-950 p-0.5">
          {(['XY', 'XZ', 'YZ'] as PlaneMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setPlane(mode)}
              className={`rounded-xs px-2 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                plane === mode
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* Orthographic SVG projection */}
      <div className="rounded-sm border border-slate-800 bg-[#07090E] p-2">
        <svg viewBox="0 0 260 220" className="h-52 w-full">
          {/* Coordinate crosshair axes */}
          <line x1={130} y1={10} x2={130} y2={210} stroke="#1e293b" strokeDasharray="3 3" />
          <line x1={10} y1={120} x2={250} y2={120} stroke="#1e293b" strokeDasharray="3 3" />

          {hasPts ? (
            <>
              {HAND_CONNECTIONS.map(([a, b], idx) => {
                const p1 = project(pts[a].x, pts[a].y, pts[a].z);
                const p2 = project(pts[b].x, pts[b].y, pts[b].z);
                return (
                  <line
                    key={idx}
                    x1={p1.u}
                    y1={p1.v}
                    x2={p2.u}
                    y2={p2.v}
                    stroke="#334155"
                    strokeWidth={1.6}
                  />
                );
              })}

              {pts.map((pt, idx) => {
                const p = project(pt.x, pt.y, pt.z);
                const isSelected = idx === selectedIdx;
                const isTip = idx === 4 || idx === 8 || idx === 12 || idx === 16 || idx === 20;
                return (
                  <circle
                    key={idx}
                    cx={p.u}
                    cy={p.v}
                    r={isSelected ? 5.5 : isTip ? 4 : 2.8}
                    fill={isSelected ? '#f59e0b' : isTip ? '#06b6d4' : '#cbd5e1'}
                    stroke="#07090e"
                    strokeWidth={1}
                    className="cursor-pointer"
                    onClick={() => setSelectedIdx(idx)}
                  />
                );
              })}
            </>
          ) : (
            <text
              x={130}
              y={114}
              textAnchor="middle"
              className="fill-slate-500 font-mono text-[11px]"
            >
              No 3D landmarks active
            </text>
          )}
        </svg>
      </div>

      {/* Selected landmark telemetry */}
      <div className="rounded-sm border border-slate-800 bg-[#07090E] p-3">
        <div className="mb-2 flex items-center justify-between">
          <label htmlFor="landmark-select" className="text-xs font-medium text-slate-300">
            Landmark Probe
          </label>
          <select
            id="landmark-select"
            value={selectedIdx}
            onChange={(e) => setSelectedIdx(Number(e.target.value))}
            className="rounded-xs border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-200 focus:outline-none focus:ring-1 focus:ring-cyan-500"
          >
            {LANDMARK_NAMES.map((name, idx) => (
              <option key={name} value={idx}>
                #{idx} {name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
          <div className="rounded-xs border border-slate-800/80 bg-slate-950 px-2.5 py-1.5">
            <div className="text-[10px] text-slate-500">X (m)</div>
            <div className="text-slate-200">
              {selectedPt ? selectedPt.x.toFixed(4) : '0.0000'}
            </div>
          </div>
          <div className="rounded-xs border border-slate-800/80 bg-slate-950 px-2.5 py-1.5">
            <div className="text-[10px] text-slate-500">Y (m)</div>
            <div className="text-slate-200">
              {selectedPt ? selectedPt.y.toFixed(4) : '0.0000'}
            </div>
          </div>
          <div className="rounded-xs border border-slate-800/80 bg-slate-950 px-2.5 py-1.5">
            <div className="text-[10px] text-slate-500">Z (m)</div>
            <div className="text-cyan-400">
              {selectedPt ? selectedPt.z.toFixed(4) : '0.0000'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
