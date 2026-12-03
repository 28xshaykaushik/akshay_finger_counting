import { FilesetResolver, HandLandmarker, type HandLandmarkerResult } from '@mediapipe/tasks-vision';
import type { InferenceConfig } from '../types/vision';

type RunningMode = 'IMAGE' | 'VIDEO';

class MediaPipeHandEngine {
  private landmarker: HandLandmarker | null = null;
  private initPromise: Promise<HandLandmarker> | null = null;
  private currentMode: RunningMode = 'IMAGE';
  private activeDelegate: 'GPU' | 'CPU' = 'GPU';
  private opLock: Promise<void> = Promise.resolve();
  private lastAppliedConfigKey = '';

  public async initialize(config: InferenceConfig): Promise<{ delegate: 'GPU' | 'CPU' }> {
    if (this.landmarker) {
      await this.syncOptions(config);
      return { delegate: this.activeDelegate };
    }

    if (!this.initPromise) {
      this.initPromise = this.createInstance(config);
    }

    await this.initPromise;
    return { delegate: this.activeDelegate };
  }

  private async createInstance(config: InferenceConfig): Promise<HandLandmarker> {
    const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');

    const baseOptions = {
      modelAssetPath: '/mediapipe/hand_landmarker.task',
    };

    const commonOpts = {
      runningMode: this.currentMode,
      numHands: config.maxHands,
      minHandDetectionConfidence: config.minDetectionConfidence,
      minHandPresenceConfidence: config.minPresenceConfidence,
      minTrackingConfidence: config.minTrackingConfidence,
    };

    try {
      this.activeDelegate = 'GPU';
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'GPU' },
        ...commonOpts,
      });
    } catch {
      this.activeDelegate = 'CPU';
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'CPU' },
        ...commonOpts,
      });
    }

    this.lastAppliedConfigKey = this.buildConfigKey(config, this.currentMode);
    return this.landmarker;
  }

  private buildConfigKey(config: InferenceConfig, mode: RunningMode): string {
    return `${mode}|${config.maxHands}|${config.minDetectionConfidence.toFixed(2)}|${config.minPresenceConfidence.toFixed(2)}|${config.minTrackingConfidence.toFixed(2)}`;
  }

  private async withLock<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.opLock;
    let release!: () => void;
    this.opLock = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  public async syncOptions(config: InferenceConfig, desiredMode?: RunningMode): Promise<void> {
    if (!this.landmarker) return;
    const mode = desiredMode ?? this.currentMode;
    const nextKey = this.buildConfigKey(config, mode);
    if (nextKey === this.lastAppliedConfigKey) return;

    await this.withLock(async () => {
      if (!this.landmarker) return;
      const recheckKey = this.buildConfigKey(config, mode);
      if (recheckKey === this.lastAppliedConfigKey) return;

      await this.landmarker.setOptions({
        runningMode: mode,
        numHands: config.maxHands,
        minHandDetectionConfidence: config.minDetectionConfidence,
        minHandPresenceConfidence: config.minPresenceConfidence,
        minTrackingConfidence: config.minTrackingConfidence,
      });
      this.currentMode = mode;
      this.lastAppliedConfigKey = recheckKey;
    });
  }

  public async detectImage(
    image: HTMLImageElement | HTMLCanvasElement,
    config: InferenceConfig
  ): Promise<{ result: HandLandmarkerResult; latencyMs: number }> {
    await this.initialize(config);
    await this.syncOptions(config, 'IMAGE');

    return this.withLock(async () => {
      if (!this.landmarker) {
        throw new Error('HandLandmarker failed to initialize.');
      }
      const t0 = performance.now();
      const result = this.landmarker.detect(image);
      const latencyMs = performance.now() - t0;
      return { result, latencyMs };
    });
  }

  public async detectVideoFrame(
    video: HTMLVideoElement,
    timestampMs: number,
    config: InferenceConfig
  ): Promise<{ result: HandLandmarkerResult; latencyMs: number } | null> {
    if (!this.landmarker) {
      await this.initialize(config);
    }
    if (this.currentMode !== 'VIDEO' || this.buildConfigKey(config, 'VIDEO') !== this.lastAppliedConfigKey) {
      await this.syncOptions(config, 'VIDEO');
    }

    if (!this.landmarker || video.readyState < 2 || video.videoWidth === 0) {
      return null;
    }

    const t0 = performance.now();
    const result = this.landmarker.detectForVideo(video, timestampMs);
    const latencyMs = performance.now() - t0;
    return { result, latencyMs };
  }

  public getDelegate(): 'GPU' | 'CPU' {
    return this.activeDelegate;
  }

  public dispose(): void {
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
      this.initPromise = null;
    }
  }
}

export const handEngine = new MediaPipeHandEngine();
