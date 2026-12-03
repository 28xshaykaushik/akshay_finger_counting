import { FINGER_ORDER, LANDMARK_NAMES } from '../ml/fingerKinematics';
import type { HandTelemetry } from '../types/vision';

interface KinematicsViewProps {
  hands: HandTelemetry[];
}

function AngleSpiderChart({ hand }: { hand: HandTelemetry | null }) {
  const size = 300;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 104;

  // 5 axes for Thumb, Index, Middle, Ring, Pinky
  const axes = FINGER_ORDER.map((name, i) => {
    const angleRad = -Math.PI / 2 + (i * 2 * Math.PI) / FINGER_ORDER.length;
    return { name, angleRad };
  });

  const rings = [0.25, 0.5, 0.75, 1.0];

  const getPolygonPoints = (ratio: number) =>
    axes
      .map((a) => {
        const x = cx + Math.cos(a.angleRad) * maxR * ratio;
        const y = cy + Math.sin(a.angleRad) * maxR * ratio;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const dataPolygon = hand
    ? axes
        .map((a) => {
          const deg = hand.fingers[a.name].extensionAngleDeg;
          const ratio = Math.max(0.05, Math.min(1, deg / 180));
          const x = cx + Math.cos(a.angleRad) * maxR * ratio;
          const y = cy + Math.sin(a.angleRad) * maxR * ratio;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ')
    : null;

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto h-72 w-72">
      {rings.map((r) => (
        <polygon
          key={r}
          points={getPolygonPoints(r)}
          fill="none"
          stroke="#1e293b"
          strokeWidth={1}
        />
      ))}

      {axes.map((a) => {
        const x2 = cx + Math.cos(a.angleRad) * maxR;
        const y2 = cy + Math.sin(a.angleRad) * maxR;
        const lx = cx + Math.cos(a.angleRad) * (maxR + 24);
        const ly = cy + Math.sin(a.angleRad) * (maxR + 24);
        const deg = hand ? `${hand.fingers[a.name].extensionAngleDeg.toFixed(0)}°` : '—';

        return (
          <g key={a.name}>
            <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="#1e293b" strokeWidth={1} />
            <text
              x={lx}
              y={ly - 3}
              textAnchor="middle"
              className="fill-slate-300 font-mono text-[10px] font-semibold"
            >
              {a.name.toUpperCase()}
            </text>
            <text
              x={lx}
              y={ly + 10}
              textAnchor="middle"
              className="fill-cyan-400 font-mono text-[10px] tabular-nums"
            >
              {deg}
            </text>
          </g>
        );
      })}

      {/* 135° calibration threshold polygon */}
      <polygon
        points={getPolygonPoints(135 / 180)}
        fill="none"
        stroke="#f59e0b"
        strokeWidth={1}
        strokeDasharray="3 3"
        opacity={0.7}
      />

      {dataPolygon && (
        <polygon
          points={dataPolygon}
          fill="rgba(6, 182, 212, 0.2)"
          stroke="#06b6d4"
          strokeWidth={2}
        />
      )}
    </svg>
  );
}

export function KinematicsView({ hands }: KinematicsViewProps) {
  const primaryHand = hands[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-100">
          3D Vector Kinematics & Joint Calibration
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">
          Rotation-invariant finger extension analysis computed in metric 3D world space (meters
          centered at palm origin) rather than naive screen-space Y-coordinate thresholds.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Radar calibration plot */}
        <div className="rounded-md border border-slate-800 bg-[#0D1119] p-5 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Digit Extension Spider Plot
              </h2>
              <p className="text-xs text-slate-400">
                Solid Cyan: Live Angle (0°–180°) · Dashed Amber: 135° Threshold
              </p>
            </div>
            <span className="font-mono text-xs text-cyan-400">
              {primaryHand ? `${primaryHand.handedness} Hand` : 'No active hand'}
            </span>
          </div>

          <AngleSpiderChart hand={primaryHand} />

          <div className="mt-4 space-y-2 border-t border-slate-800 pt-4 text-xs text-slate-300">
            <div className="font-semibold text-slate-100">Cosine Vector Formulation</div>
            <p className="font-mono text-[11px] leading-relaxed text-cyan-300">
              θ = arccos( (BA · BC) / (‖BA‖ · ‖BC‖) ) × (180 / π)
            </p>
            <p className="text-slate-400 leading-relaxed">
              For Index–Pinky, vertex B is the PIP joint (landmarks 6, 10, 14, 18). For the Thumb,
              IP joint angle (2→3→4) is paired with palm-normalized abduction distance from Thumb
              Tip (4) to Pinky MCP (17).
            </p>
          </div>
        </div>

        {/* 21-Landmark Anatomical Topology Table */}
        <div className="rounded-md border border-slate-800 bg-[#0D1119] p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                21-Point Hand Landmark Topology
              </h2>
              <p className="text-xs text-slate-400">
                Live normalized & 3D metric coordinates for {primaryHand ? `${primaryHand.handedness} Hand` : 'active frame'}
              </p>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              21 vertices · 21 edges
            </span>
          </div>

          <div className="max-h-[420px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#0D1119] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 font-medium">ID</th>
                  <th className="py-2 font-medium">Anatomical Landmark</th>
                  <th className="py-2 text-right font-medium">Norm X</th>
                  <th className="py-2 text-right font-medium">Norm Y</th>
                  <th className="py-2 text-right font-medium">World Z (m)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {LANDMARK_NAMES.map((name, idx) => {
                  const pt2d = primaryHand?.landmarks[idx];
                  const pt3d = primaryHand?.worldLandmarks[idx];
                  const isTip = idx === 4 || idx === 8 || idx === 12 || idx === 16 || idx === 20;
                  return (
                    <tr key={name} className={isTip ? 'bg-cyan-500/5' : ''}>
                      <td className="py-1.5 text-slate-400">#{idx}</td>
                      <td className={`py-1.5 font-sans ${isTip ? 'font-semibold text-cyan-300' : 'text-slate-200'}`}>
                        {name}
                      </td>
                      <td className="py-1.5 text-right text-slate-300">
                        {pt2d ? pt2d.x.toFixed(4) : '—'}
                      </td>
                      <td className="py-1.5 text-right text-slate-300">
                        {pt2d ? pt2d.y.toFixed(4) : '—'}
                      </td>
                      <td className="py-1.5 text-right text-cyan-400">
                        {pt3d ? pt3d.z.toFixed(4) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
