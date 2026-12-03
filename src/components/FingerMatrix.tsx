import { FINGER_ORDER } from '../ml/fingerKinematics';
import type { HandTelemetry, HistoryPoint } from '../types/vision';

interface FingerMatrixProps {
  hands: HandTelemetry[];
  history: HistoryPoint[];
}

function TelemetrySparkChart({ history }: { history: HistoryPoint[] }) {
  const width = 560;
  const height = 110;
  const padL = 28;
  const padR = 10;
  const padT = 10;
  const padB = 20;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const points = history.slice(-60);
  const maxLatency = Math.max(40, ...points.map((p) => p.latencyMs));

  const buildCountPath = () => {
    if (points.length === 0) return '';
    return points
      .map((p, idx) => {
        const x = padL + (points.length === 1 ? plotW : (idx / (points.length - 1)) * plotW);
        const y = padT + plotH - (Math.min(10, p.totalFingers) / 10) * plotH;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const buildLatencyPath = () => {
    if (points.length === 0) return '';
    return points
      .map((p, idx) => {
        const x = padL + (points.length === 1 ? plotW : (idx / (points.length - 1)) * plotW);
        const y = padT + plotH - (Math.min(maxLatency, p.latencyMs) / maxLatency) * plotH;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div className="rounded-md border border-slate-800 bg-[#0D1119] p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Temporal Inference Stream</h3>
          <p className="text-xs text-slate-400">
            60-frame sliding window · Solid Cyan: Finger Count (0–10) · Dashed Amber: Latency (ms)
          </p>
        </div>
        <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
          <span className="text-cyan-400">
            Count: {points.length > 0 ? points[points.length - 1].totalFingers : 0}
          </span>
          <span className="text-amber-400">
            Latency:{' '}
            {points.length > 0 ? `${points[points.length - 1].latencyMs.toFixed(1)} ms` : '0.0 ms'}
          </span>
        </div>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-28 w-full"
          role="img"
          aria-label="Real-time finger count and inference latency chart"
        >
          {/* Horizontal grid lines at 0, 5, 10 */}
          {[0, 5, 10].map((val) => {
            const y = padT + plotH - (val / 10) * plotH;
            return (
              <g key={val}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#1e293b"
                  strokeWidth={1}
                />
                <text
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-500 font-mono text-[9px]"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {points.length > 1 ? (
            <>
              <path
                d={buildLatencyPath()}
                fill="none"
                stroke="#f59e0b"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                opacity={0.75}
              />
              <path d={buildCountPath()} fill="none" stroke="#06b6d4" strokeWidth={2} />
            </>
          ) : (
            <text
              x={width / 2}
              y={height / 2}
              textAnchor="middle"
              className="fill-slate-500 font-mono text-[11px]"
            >
              Awaiting inference frames
            </text>
          )}
        </svg>
      </div>
    </div>
  );
}

export function FingerMatrix({ hands, history }: FingerMatrixProps) {
  return (
    <div className="space-y-4">
      <div className="rounded-md border border-slate-800 bg-[#0D1119] p-4">
        <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Per-Digit Kinematic Matrix</h3>
            <p className="text-xs text-slate-400">
              3D PIP/IP joint extension angles and curl ratios per detected hand
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {hands.length} {hands.length === 1 ? 'hand' : 'hands'} active
          </span>
        </div>

        {hands.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            Position one or both hands in frame to inspect real-time joint angles and finger states.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {hands.map((hand) => (
              <div
                key={`${hand.handedness}-${hand.id}`}
                className="rounded-sm border border-slate-800/90 bg-[#07090E] p-3"
              >
                <div className="mb-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-100">{hand.handedness} Hand</span>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-400">{hand.gestureLabel}</span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-cyan-400 tabular-nums">
                    {hand.fingerCount} / 5 extended
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-1.5 font-medium">Digit</th>
                        <th className="py-1.5 font-medium">State</th>
                        <th className="py-1.5 text-right font-medium">Joint Angle</th>
                        <th className="py-1.5 text-right font-medium">Curl</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {FINGER_ORDER.map((name) => {
                        const f = hand.fingers[name];
                        return (
                          <tr key={name}>
                            <td className="py-1.5 font-medium text-slate-200">{name}</td>
                            <td className="py-1.5">
                              <span
                                className={`font-mono text-[11px] font-medium ${
                                  f.isExtended ? 'text-cyan-400' : 'text-slate-500'
                                }`}
                              >
                                {f.isExtended ? '● Extended' : '○ Flexed'}
                              </span>
                            </td>
                            <td className="py-1.5 text-right font-mono text-slate-200 tabular-nums">
                              {f.extensionAngleDeg.toFixed(1)}°
                            </td>
                            <td className="py-1.5 text-right font-mono text-slate-400 tabular-nums">
                              {(f.curlRatio * 100).toFixed(0)}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <TelemetrySparkChart history={history} />
    </div>
  );
}
