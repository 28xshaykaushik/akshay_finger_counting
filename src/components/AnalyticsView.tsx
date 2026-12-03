import { useMemo, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import type { SessionRecord } from '../types/vision';

interface AnalyticsViewProps {
  records: SessionRecord[];
  onClearRecords: () => void;
  peakFps: number;
}

export function AnalyticsView({ records, onClearRecords, peakFps }: AnalyticsViewProps) {
  const [sourceFilter, setSourceFilter] = useState<'all' | 'webcam' | 'sample' | 'upload'>('all');

  const filtered = useMemo(() => {
    if (sourceFilter === 'all') return records;
    return records.filter((r) => r.sourceMode === sourceFilter);
  }, [records, sourceFilter]);

  const stats = useMemo(() => {
    if (filtered.length === 0) {
      return { meanLatency: 0, meanConfidence: 0, modalCount: 0 };
    }
    const sumLat = filtered.reduce((acc, r) => acc + r.latencyMs, 0);
    const sumConf = filtered.reduce((acc, r) => acc + r.confidence, 0);
    const freq = new Map<number, number>();
    let bestCount = 0;
    let bestFreq = 0;
    for (const r of filtered) {
      const next = (freq.get(r.totalFingers) ?? 0) + 1;
      freq.set(r.totalFingers, next);
      if (next > bestFreq) {
        bestFreq = next;
        bestCount = r.totalFingers;
      }
    }
    return {
      meanLatency: sumLat / filtered.length,
      meanConfidence: (sumConf / filtered.length) * 100,
      modalCount: bestCount,
    };
  }, [filtered]);

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const header = [
      'id',
      'timestamp_iso',
      'total_fingers',
      'left_fingers',
      'right_fingers',
      'hands_detected',
      'gesture',
      'latency_ms',
      'confidence',
      'source_mode',
    ];
    const rows = filtered.map((r) =>
      [
        r.id,
        new Date(r.timestamp).toISOString(),
        r.totalFingers,
        r.leftFingers ?? '',
        r.rightFingers ?? '',
        r.handsDetected,
        `"${r.gesture}"`,
        r.latencyMs.toFixed(2),
        r.confidence.toFixed(4),
        r.sourceMode,
      ].join(',')
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `phalanxvision-telemetry-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    if (filtered.length === 0) return;
    const blob = new Blob([JSON.stringify(filtered, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `phalanxvision-telemetry-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Session Inference Telemetry
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Structured frame audit logs captured from live webcam or sample inference runs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-sm border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/60 hover:text-cyan-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-sm border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/60 hover:text-cyan-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={onClearRecords}
            disabled={records.length === 0}
            className="inline-flex items-center gap-1.5 rounded-sm border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear Logs</span>
          </button>
        </div>
      </div>

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-md border border-slate-800 bg-[#0D1119] p-4">
          <div className="text-xs font-medium text-slate-400">Logged Frames</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-100 tabular-nums">
            {filtered.length}
          </div>
        </div>
        <div className="rounded-md border border-slate-800 bg-[#0D1119] p-4">
          <div className="text-xs font-medium text-slate-400">Mean Inference Latency</div>
          <div className="mt-1 font-mono text-2xl font-bold text-cyan-400 tabular-nums">
            {stats.meanLatency.toFixed(1)}
            <span className="ml-1.5 text-xs font-normal text-slate-400">ms</span>
          </div>
        </div>
        <div className="rounded-md border border-slate-800 bg-[#0D1119] p-4">
          <div className="text-xs font-medium text-slate-400">Mean Hand Confidence</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-100 tabular-nums">
            {stats.meanConfidence.toFixed(1)}
            <span className="ml-1 text-xs font-normal text-slate-400">%</span>
          </div>
        </div>
        <div className="rounded-md border border-slate-800 bg-[#0D1119] p-4">
          <div className="text-xs font-medium text-slate-400">Modal Count / Peak FPS</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">
            {stats.modalCount}
            <span className="ml-2 text-xs font-normal text-slate-400">/ {peakFps} FPS</span>
          </div>
        </div>
      </div>

      {/* Filter bar + Table */}
      <div className="rounded-md border border-slate-800 bg-[#0D1119] p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-sm border border-slate-800 bg-slate-950 p-1">
            {(['all', 'webcam', 'sample', 'upload'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSourceFilter(mode)}
                className={`rounded-xs px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                  sourceFilter === mode
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode === 'all' ? 'All Sources' : mode}
              </button>
            ))}
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            Showing {filtered.length} records
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            No logged telemetry frames yet. Use <span className="text-slate-200">Log Frame</span> or{' '}
            <span className="text-slate-200">Auto-Log</span> in Live Studio to record real-time ML
            predictions.
          </div>
        ) : (
          <div className="max-h-[420px] overflow-x-auto overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-800 bg-[#0D1119] text-slate-400">
                <tr>
                  <th className="py-2 pr-4 font-medium">Timestamp</th>
                  <th className="py-2 pr-4 font-medium">Source</th>
                  <th className="py-2 pr-4 font-medium">Total Fingers</th>
                  <th className="py-2 pr-4 font-medium">Left / Right</th>
                  <th className="py-2 pr-4 font-medium">Classified Gesture</th>
                  <th className="py-2 pr-4 text-right font-medium">Confidence</th>
                  <th className="py-2 text-right font-medium">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-900/40">
                    <td className="py-2 pr-4 text-slate-400">
                      {new Date(row.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2 pr-4 font-sans capitalize text-slate-300">
                      {row.sourceMode}
                    </td>
                    <td className="py-2 pr-4 font-bold text-cyan-400">{row.totalFingers}</td>
                    <td className="py-2 pr-4 text-slate-300">
                      L:{row.leftFingers ?? '—'} · R:{row.rightFingers ?? '—'}
                    </td>
                    <td className="py-2 pr-4 font-sans text-slate-200">{row.gesture}</td>
                    <td className="py-2 pr-4 text-right text-slate-300">
                      {(row.confidence * 100).toFixed(1)}%
                    </td>
                    <td className="py-2 text-right text-amber-400">{row.latencyMs.toFixed(1)} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
