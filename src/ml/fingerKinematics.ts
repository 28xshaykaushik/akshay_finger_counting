import type {
  BoundingBox,
  FingerName,
  FingerTelemetry,
  HandednessLabel,
  HandTelemetry,
  Point3D,
} from '../types/vision';

export const FINGER_ORDER: FingerName[] = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];

export const LANDMARK_NAMES: string[] = [
  'WRIST',
  'THUMB_CMC',
  'THUMB_MCP',
  'THUMB_IP',
  'THUMB_TIP',
  'INDEX_MCP',
  'INDEX_PIP',
  'INDEX_DIP',
  'INDEX_TIP',
  'MIDDLE_MCP',
  'MIDDLE_PIP',
  'MIDDLE_DIP',
  'MIDDLE_TIP',
  'RING_MCP',
  'RING_PIP',
  'RING_DIP',
  'RING_TIP',
  'PINKY_MCP',
  'PINKY_PIP',
  'PINKY_DIP',
  'PINKY_TIP',
];

export const HAND_CONNECTIONS: Array<[number, number, FingerName | 'Palm']> = [
  // Palm structural cage
  [0, 1, 'Palm'],
  [0, 5, 'Palm'],
  [0, 17, 'Palm'],
  [5, 9, 'Palm'],
  [9, 13, 'Palm'],
  [13, 17, 'Palm'],
  // Thumb chain
  [1, 2, 'Thumb'],
  [2, 3, 'Thumb'],
  [3, 4, 'Thumb'],
  // Index chain
  [5, 6, 'Index'],
  [6, 7, 'Index'],
  [7, 8, 'Index'],
  // Middle chain
  [9, 10, 'Middle'],
  [10, 11, 'Middle'],
  [11, 12, 'Middle'],
  // Ring chain
  [13, 14, 'Ring'],
  [14, 15, 'Ring'],
  [15, 16, 'Ring'],
  // Pinky chain
  [17, 18, 'Pinky'],
  [18, 19, 'Pinky'],
  [19, 20, 'Pinky'],
];

export const FINGER_TIP_INDICES: Record<FingerName, number> = {
  Thumb: 4,
  Index: 8,
  Middle: 12,
  Ring: 16,
  Pinky: 20,
};

function distance3D(a: Point3D, b: Point3D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function distance2D(a: Point3D, b: Point3D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Computes interior angle (in degrees, 0..180) at vertex B formed by segments BA and BC.
 * A straight extended finger approaches 180°, while a tightly curled finger drops below 90°.
 */
export function computeJointAngleDeg(a: Point3D, b: Point3D, c: Point3D): number {
  const baX = a.x - b.x;
  const baY = a.y - b.y;
  const baZ = (a.z ?? 0) - (b.z ?? 0);

  const bcX = c.x - b.x;
  const bcY = c.y - b.y;
  const bcZ = (c.z ?? 0) - (b.z ?? 0);

  const magBA = Math.sqrt(baX * baX + baY * baY + baZ * baZ);
  const magBC = Math.sqrt(bcX * bcX + bcY * bcY + bcZ * bcZ);

  if (magBA < 1e-6 || magBC < 1e-6) {
    return 0;
  }

  const dot = baX * bcX + baY * bcY + baZ * bcZ;
  const cosTheta = Math.max(-1, Math.min(1, dot / (magBA * magBC)));
  return (Math.acos(cosTheta) * 180) / Math.PI;
}

function classifyFinger(
  name: FingerName,
  landmarks2D: Point3D[],
  landmarks3D: Point3D[],
  palmScale2D: number,
  palmScale3D: number,
  confidence: number
): FingerTelemetry {
  const pts = landmarks3D.length === 21 ? landmarks3D : landmarks2D;
  const scale = landmarks3D.length === 21 ? palmScale3D : palmScale2D;

  if (name === 'Thumb') {
    // Thumb landmarks: 1=CMC, 2=MCP, 3=IP, 4=TIP
    const ipAngle = computeJointAngleDeg(pts[2], pts[3], pts[4]);
    const mcpAngle = computeJointAngleDeg(pts[1], pts[2], pts[3]);

    // Normalized abduction relative to Pinky MCP (17) and Index MCP (5)
    const tipToPinkyMcp = distance3D(pts[4], pts[17]) / Math.max(scale, 1e-5);
    const ipToPinkyMcp = distance3D(pts[3], pts[17]) / Math.max(scale, 1e-5);
    const tipToIndexMcp = distance3D(pts[4], pts[5]) / Math.max(scale, 1e-5);

    // 2D distance checks for robust frontal palm/dorsal orientation
    const tipToWrist = distance2D(landmarks2D[4], landmarks2D[0]) / Math.max(palmScale2D, 1e-5);
    const pipToWrist = distance2D(landmarks2D[3], landmarks2D[0]) / Math.max(palmScale2D, 1e-5);

    const isStraight = ipAngle >= 140 && mcpAngle >= 135;
    const isAbducted = tipToPinkyMcp > ipToPinkyMcp * 1.06 && tipToIndexMcp > 0.42;
    const notTucked = tipToPinkyMcp > 0.88;

    const isExtended = isStraight && isAbducted && notTucked;

    const curlRatio = Math.max(0, Math.min(1, (180 - ipAngle) / 110));

    return {
      name,
      isExtended,
      extensionAngleDeg: Number(ipAngle.toFixed(1)),
      secondaryAngleDeg: Number(mcpAngle.toFixed(1)),
      curlRatio: Number(curlRatio.toFixed(3)),
      tipToWristDist: Number(tipToWrist.toFixed(3)),
      pipToWristDist: Number(pipToWrist.toFixed(3)),
      confidence,
    };
  }

  const jointMap: Record<Exclude<FingerName, 'Thumb'>, [number, number, number, number]> = {
    Index: [5, 6, 7, 8],
    Middle: [9, 10, 11, 12],
    Ring: [13, 14, 15, 16],
    Pinky: [17, 18, 19, 20],
  };

  const [mcpIdx, pipIdx, dipIdx, tipIdx] = jointMap[name];

  const pipAngle = computeJointAngleDeg(pts[mcpIdx], pts[pipIdx], pts[dipIdx]);
  const dipAngle = computeJointAngleDeg(pts[pipIdx], pts[dipIdx], pts[tipIdx]);
  const mcpExtensionAngle = computeJointAngleDeg(pts[0], pts[mcpIdx], pts[pipIdx]);

  // Normalized wrist distances in 2D image plane and 3D world space
  const tipToWrist2D = distance2D(landmarks2D[tipIdx], landmarks2D[0]) / Math.max(palmScale2D, 1e-5);
  const pipToWrist2D = distance2D(landmarks2D[pipIdx], landmarks2D[0]) / Math.max(palmScale2D, 1e-5);
  const tipToMcpDist = distance3D(pts[tipIdx], pts[mcpIdx]) / Math.max(scale, 1e-5);

  const avgPhalanxAngle = (pipAngle + dipAngle) / 2;

  // Dual criterion: high joint straightness + tip extends farther from wrist than PIP
  const geometricReach = tipToWrist2D > pipToWrist2D * 1.12;
  const angleExtended = pipAngle >= 134 && dipAngle >= 136 && mcpExtensionAngle >= 122;
  const stronglyExtended = avgPhalanxAngle >= 152 && tipToMcpDist > 0.55;

  const isExtended = stronglyExtended || (angleExtended && geometricReach);
  const curlRatio = Math.max(0, Math.min(1, (180 - avgPhalanxAngle) / 120));

  return {
    name,
    isExtended,
    extensionAngleDeg: Number(pipAngle.toFixed(1)),
    secondaryAngleDeg: Number(dipAngle.toFixed(1)),
    curlRatio: Number(curlRatio.toFixed(3)),
    tipToWristDist: Number(tipToWrist2D.toFixed(3)),
    pipToWristDist: Number(pipToWrist2D.toFixed(3)),
    confidence,
  };
}

export function classifyGesture(fingers: Record<FingerName, FingerTelemetry>): string {
  const mask = FINGER_ORDER.map((f) => (fingers[f].isExtended ? '1' : '0')).join('');

  switch (mask) {
    case '00000':
      return 'Closed Fist';
    case '10000':
      return 'Thumb Extended';
    case '01000':
      return 'Index Point';
    case '01100':
      return 'Victory / Peace';
    case '11000':
      return 'L-Frame / Two';
    case '01001':
      return 'Rock / Horns';
    case '10001':
      return 'Shaka / Call';
    case '11001':
      return 'I Love You';
    case '01110':
      return 'Three Count';
    case '11100':
      return 'Three (Thumb + 2)';
    case '00111':
      return 'Three (OK Shape)';
    case '01111':
      return 'Four Count';
    case '11110':
      return 'Four (Thumb + 3)';
    case '11111':
      return 'Open Palm';
    default: {
      const count = FINGER_ORDER.filter((f) => fingers[f].isExtended).length;
      return `${count} Finger${count === 1 ? '' : 's'} Extended`;
    }
  }
}

export function computeHandTelemetry(
  handId: number,
  landmarks2D: Point3D[],
  worldLandmarks3D: Point3D[],
  rawHandedness: string,
  confidence: number,
  isMirrored: boolean
): HandTelemetry {
  // MediaPipe reports handedness from the subject's perspective on non-mirrored frames.
  // When webcam feed is visually mirrored for selfie display, invert Left <-> Right if needed.
  let handedness: HandednessLabel = rawHandedness === 'Left' ? 'Left' : 'Right';
  if (isMirrored) {
    handedness = handedness === 'Left' ? 'Right' : 'Left';
  }

  const palmScale2D = distance2D(landmarks2D[0], landmarks2D[9]);
  const pts3D = worldLandmarks3D.length === 21 ? worldLandmarks3D : landmarks2D;
  const palmScale3D = distance3D(pts3D[0], pts3D[9]);

  const fingers = {} as Record<FingerName, FingerTelemetry>;
  let rawFingerCount = 0;

  for (const name of FINGER_ORDER) {
    const telemetry = classifyFinger(
      name,
      landmarks2D,
      pts3D,
      palmScale2D,
      palmScale3D,
      confidence
    );
    fingers[name] = telemetry;
    if (telemetry.isExtended) {
      rawFingerCount += 1;
    }
  }

  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;

  for (const pt of landmarks2D) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }

  const boundingBox: BoundingBox = {
    minX: Math.max(0, minX - 0.03),
    minY: Math.max(0, minY - 0.03),
    maxX: Math.min(1, maxX + 0.03),
    maxY: Math.min(1, maxY + 0.03),
  };

  // Palm centroid = average of Wrist (0), Index MCP (5), Middle MCP (9), Ring MCP (13), Pinky MCP (17)
  const palmIndices = [0, 5, 9, 13, 17];
  const palmCenter: Point3D = {
    x: palmIndices.reduce((acc, idx) => acc + landmarks2D[idx].x, 0) / palmIndices.length,
    y: palmIndices.reduce((acc, idx) => acc + landmarks2D[idx].y, 0) / palmIndices.length,
    z: palmIndices.reduce((acc, idx) => acc + (landmarks2D[idx].z ?? 0), 0) / palmIndices.length,
  };

  return {
    id: handId,
    handedness,
    confidence,
    rawFingerCount,
    fingerCount: rawFingerCount,
    fingers,
    gestureLabel: classifyGesture(fingers),
    landmarks: landmarks2D,
    worldLandmarks: pts3D,
    boundingBox,
    palmCenter,
    palmScale: Number(palmScale2D.toFixed(4)),
  };
}

/**
 * Temporal majority-vote smoother to stabilize single-frame classification jitter
 * without sacrificing responsiveness.
 */
export class TemporalFingerSmoother {
  private buffers = new Map<string, number[]>();

  public pushAndGetMode(key: string, value: number, windowSize: number): number {
    const safeWindow = Math.max(1, Math.min(12, Math.round(windowSize)));
    if (safeWindow === 1) {
      this.buffers.set(key, [value]);
      return value;
    }

    const buf = this.buffers.get(key) ?? [];
    buf.push(value);
    while (buf.length > safeWindow) {
      buf.shift();
    }
    this.buffers.set(key, buf);

    const freq = new Map<number, number>();
    let bestVal = value;
    let bestCount = 0;

    for (const v of buf) {
      const next = (freq.get(v) ?? 0) + 1;
      freq.set(v, next);
      if (next > bestCount || (next === bestCount && v === value)) {
        bestCount = next;
        bestVal = v;
      }
    }

    return bestVal;
  }

  public clear(): void {
    this.buffers.clear();
  }
}
