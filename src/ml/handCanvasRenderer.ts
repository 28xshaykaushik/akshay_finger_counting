import type { FingerName, HandTelemetry, InferenceConfig, Point3D } from '../types/vision';
import { FINGER_ORDER, FINGER_TIP_INDICES, HAND_CONNECTIONS } from './fingerKinematics';

const FINGER_COLORS: Record<FingerName | 'Palm', string> = {
  Palm: '#64748b',
  Thumb: '#f59e0b',
  Index: '#06b6d4',
  Middle: '#22d3ee',
  Ring: '#38bdf8',
  Pinky: '#818cf8',
};

function depthToColor(z: number): string {
  // Normalized Z around wrist ~ [-0.15, +0.10], negative is closer to camera
  const clamped = Math.max(-0.14, Math.min(0.08, z));
  const t = 1 - (clamped + 0.14) / 0.22; // 1 = closest, 0 = farthest
  const r = Math.round(56 + t * 190);
  const g = Math.round(189 - t * 30);
  const b = Math.round(248 - t * 190);
  return `rgb(${r}, ${g}, ${b})`;
}

export interface RenderViewportRect {
  offsetX: number;
  offsetY: number;
  drawWidth: number;
  drawHeight: number;
}

/**
 * Computes object-contain destination rectangle inside a canvas of size (canvasW, canvasH)
 * for a media source of intrinsic dimensions (mediaW, mediaH).
 */
export function computeContainRect(
  canvasW: number,
  canvasH: number,
  mediaW: number,
  mediaH: number
): RenderViewportRect {
  if (canvasW <= 0 || canvasH <= 0 || mediaW <= 0 || mediaH <= 0) {
    return { offsetX: 0, offsetY: 0, drawWidth: canvasW, drawHeight: canvasH };
  }

  const canvasRatio = canvasW / canvasH;
  const mediaRatio = mediaW / mediaH;

  if (mediaRatio > canvasRatio) {
    const drawWidth = canvasW;
    const drawHeight = canvasW / mediaRatio;
    return {
      offsetX: 0,
      offsetY: (canvasH - drawHeight) / 2,
      drawWidth,
      drawHeight,
    };
  }

  const drawHeight = canvasH;
  const drawWidth = canvasH * mediaRatio;
  return {
    offsetX: (canvasW - drawWidth) / 2,
    offsetY: 0,
    drawWidth,
    drawHeight,
  };
}

function projectPoint(
  pt: Point3D,
  rect: RenderViewportRect,
  mirror: boolean
): { x: number; y: number } {
  const normX = mirror ? 1 - pt.x : pt.x;
  return {
    x: rect.offsetX + normX * rect.drawWidth,
    y: rect.offsetY + pt.y * rect.drawHeight,
  };
}

export function renderHandTelemetryOverlay(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  rect: RenderViewportRect,
  hands: HandTelemetry[],
  config: InferenceConfig,
  mirror: boolean
): void {
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  if (hands.length === 0) return;

  for (const hand of hands) {
    const pts = hand.landmarks;
    if (pts.length !== 21) continue;

    // 1. Bounding box & handedness label
    if (config.showBoundingBox) {
      const x1Raw = rect.offsetX + (mirror ? 1 - hand.boundingBox.maxX : hand.boundingBox.minX) * rect.drawWidth;
      const x2Raw = rect.offsetX + (mirror ? 1 - hand.boundingBox.minX : hand.boundingBox.maxX) * rect.drawWidth;
      const bx = Math.min(x1Raw, x2Raw);
      const bw = Math.abs(x2Raw - x1Raw);
      const by = rect.offsetY + hand.boundingBox.minY * rect.drawHeight;
      const bh = (hand.boundingBox.maxY - hand.boundingBox.minY) * rect.drawHeight;

      ctx.save();
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.setLineDash([]);

      // Precision corner ticks
      const tick = Math.min(14, bw * 0.18, bh * 0.18);
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      // Top-left
      ctx.moveTo(bx, by + tick);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + tick, by);
      // Top-right
      ctx.moveTo(bx + bw - tick, by);
      ctx.lineTo(bx + bw, by);
      ctx.lineTo(bx + bw, by + tick);
      // Bottom-left
      ctx.moveTo(bx, by + bh - tick);
      ctx.lineTo(bx, by + bh);
      ctx.lineTo(bx + tick, by + bh);
      // Bottom-right
      ctx.moveTo(bx + bw - tick, by + bh);
      ctx.lineTo(bx + bw, by + bh);
      ctx.lineTo(bx + bw, by + bh - tick);
      ctx.stroke();

      // Label tag
      const label = `${hand.handedness.toUpperCase()} · ${hand.fingerCount}F · ${Math.round(hand.confidence * 100)}%`;
      ctx.font = '600 11px "JetBrains Mono", monospace';
      const textWidth = ctx.measureText(label).width;
      const tagX = bx;
      const tagY = Math.max(rect.offsetY + 20, by - 6);
      ctx.fillStyle = 'rgba(7, 9, 14, 0.85)';
      ctx.fillRect(tagX, tagY - 16, textWidth + 12, 20);
      ctx.strokeStyle = 'rgba(6, 182, 212, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(tagX, tagY - 16, textWidth + 12, 20);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(label, tagX + 6, tagY - 2);
      ctx.restore();
    }

    // 2. Palm center to extended fingertip kinematic vectors
    if (config.showVectors) {
      const palmPx = projectPoint(hand.palmCenter, rect, mirror);
      ctx.save();
      for (const name of FINGER_ORDER) {
        const finger = hand.fingers[name];
        const tipIdx = FINGER_TIP_INDICES[name];
        const tipPx = projectPoint(pts[tipIdx], rect, mirror);

        ctx.beginPath();
        ctx.moveTo(palmPx.x, palmPx.y);
        ctx.lineTo(tipPx.x, tipPx.y);
        ctx.strokeStyle = finger.isExtended
          ? 'rgba(6, 182, 212, 0.65)'
          : 'rgba(100, 116, 139, 0.22)';
        ctx.lineWidth = finger.isExtended ? 1.5 : 1;
        ctx.setLineDash(finger.isExtended ? [] : [3, 3]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // Draw palm centroid marker
      ctx.beginPath();
      ctx.arc(palmPx.x, palmPx.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
      ctx.restore();
    }

    // 3. Skeletal bone connections
    if (config.showSkeleton) {
      ctx.save();
      ctx.lineCap = 'round';
      for (const [startIdx, endIdx, group] of HAND_CONNECTIONS) {
        const p1 = projectPoint(pts[startIdx], rect, mirror);
        const p2 = projectPoint(pts[endIdx], rect, mirror);

        const isFingerActive = group === 'Palm' ? true : hand.fingers[group].isExtended;

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);

        if (config.showDepthColor) {
          const avgZ = ((pts[startIdx].z ?? 0) + (pts[endIdx].z ?? 0)) / 2;
          ctx.strokeStyle = depthToColor(avgZ);
        } else if (group === 'Palm') {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
        } else {
          ctx.strokeStyle = isFingerActive ? FINGER_COLORS[group] : 'rgba(100, 116, 139, 0.45)';
        }

        ctx.lineWidth = group === 'Palm' ? 1.8 : isFingerActive ? 2.6 : 1.6;
        ctx.stroke();
      }

      // 4. Landmark joints & extended fingertip beacons
      for (let i = 0; i < pts.length; i++) {
        const px = projectPoint(pts[i], rect, mirror);
        const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;

        let fingerExtended = false;
        if (i === 4) fingerExtended = hand.fingers.Thumb.isExtended;
        if (i === 8) fingerExtended = hand.fingers.Index.isExtended;
        if (i === 12) fingerExtended = hand.fingers.Middle.isExtended;
        if (i === 16) fingerExtended = hand.fingers.Ring.isExtended;
        if (i === 20) fingerExtended = hand.fingers.Pinky.isExtended;

        if (isTip && fingerExtended) {
          ctx.beginPath();
          ctx.arc(px.x, px.y, 10, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(6, 182, 212, 0.7)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(px.x, px.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#06b6d4';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(px.x, px.y, i === 0 ? 5 : 3.5, 0, Math.PI * 2);
          ctx.fillStyle = config.showDepthColor
            ? depthToColor(pts[i].z ?? 0)
            : i === 0
              ? '#f59e0b'
              : '#e2e8f0';
          ctx.fill();
          ctx.strokeStyle = '#07090e';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        if (config.showIndices) {
          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
          ctx.fillText(String(i), px.x + 6, px.y - 4);
        }
      }
      ctx.restore();
    }
  }
}

export function exportAnnotatedSnapshot(
  sourceEl: HTMLVideoElement | HTMLImageElement,
  overlayCanvas: HTMLCanvasElement,
  totalFingers: number,
  latencyMs: number,
  hands: HandTelemetry[],
  mirror: boolean
): string {
  const width = overlayCanvas.width || 1280;
  const height = overlayCanvas.height || 720;

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#07090e';
  ctx.fillRect(0, 0, width, height);

  const mediaW =
    sourceEl instanceof HTMLVideoElement ? sourceEl.videoWidth : sourceEl.naturalWidth;
  const mediaH =
    sourceEl instanceof HTMLVideoElement ? sourceEl.videoHeight : sourceEl.naturalHeight;

  const rect = computeContainRect(width, height, mediaW, mediaH);

  ctx.save();
  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(
      sourceEl,
      width - (rect.offsetX + rect.drawWidth),
      rect.offsetY,
      rect.drawWidth,
      rect.drawHeight
    );
  } else {
    ctx.drawImage(sourceEl, rect.offsetX, rect.offsetY, rect.drawWidth, rect.drawHeight);
  }
  ctx.restore();

  ctx.drawImage(overlayCanvas, 0, 0);

  // Subtle corner telemetry stamp
  ctx.fillStyle = 'rgba(7, 9, 14, 0.86)';
  ctx.fillRect(16, 16, 340, 56);
  ctx.strokeStyle = 'rgba(6, 182, 212, 0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(16, 16, 340, 56);

  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillStyle = '#06b6d4';
  ctx.fillText(`PHALANXVISION · FINGERS: ${totalFingers}`, 28, 40);

  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.fillStyle = '#cbd5e1';
  const handSummary =
    hands.map((h) => `${h.handedness}:${h.fingerCount}`).join(' · ') || 'No hand';
  ctx.fillText(`${handSummary} · ${latencyMs.toFixed(1)} ms`, 28, 59);

  return out.toDataURL('image/png');
}
