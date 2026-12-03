export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export type FingerName = 'Thumb' | 'Index' | 'Middle' | 'Ring' | 'Pinky';

export type HandednessLabel = 'Left' | 'Right';

export type SourceMode = 'webcam' | 'sample' | 'upload';

export interface FingerTelemetry {
  name: FingerName;
  isExtended: boolean;
  extensionAngleDeg: number;
  secondaryAngleDeg: number;
  curlRatio: number;
  tipToWristDist: number;
  pipToWristDist: number;
  confidence: number;
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface HandTelemetry {
  id: number;
  handedness: HandednessLabel;
  confidence: number;
  rawFingerCount: number;
  fingerCount: number;
  fingers: Record<FingerName, FingerTelemetry>;
  gestureLabel: string;
  landmarks: Point3D[];
  worldLandmarks: Point3D[];
  boundingBox: BoundingBox;
  palmCenter: Point3D;
  palmScale: number;
}

export interface FrameTelemetry {
  timestamp: number;
  totalRawFingers: number;
  totalFingers: number;
  hands: HandTelemetry[];
  inferenceLatencyMs: number;
  fps: number;
  sourceMode: SourceMode;
  resolution: { width: number; height: number };
}

export interface InferenceConfig {
  maxHands: 1 | 2;
  minDetectionConfidence: number;
  minPresenceConfidence: number;
  minTrackingConfidence: number;
  smoothingWindow: number;
  mirrorFeed: boolean;
  showSkeleton: boolean;
  showIndices: boolean;
  showVectors: boolean;
  showBoundingBox: boolean;
  showDepthColor: boolean;
}

export interface SessionRecord {
  id: string;
  timestamp: number;
  totalFingers: number;
  leftFingers: number | null;
  rightFingers: number | null;
  handsDetected: number;
  gesture: string;
  latencyMs: number;
  confidence: number;
  sourceMode: SourceMode;
}

export interface HistoryPoint {
  timestamp: number;
  totalFingers: number;
  latencyMs: number;
  handsDetected: number;
}

export interface SamplePreset {
  id: string;
  label: string;
  expectedCount: number;
  description: string;
  imageSrc: string;
}
