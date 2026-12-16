import { ModelCapabilities, GenerationMode } from '../models/model-manifest.js';

export interface VideoGenerationRequest {
  jobId: string;
  modelId: string;
  mode: GenerationMode;
  prompt: string;
  negativePrompt?: string;
  referenceImagePath?: string;
  firstFrameImage?: string;
  width: number;
  height: number;
  frameCount: number;
  frameRate: number;
  seed: number;
  steps: number;
  cfgScale: number;
  stgScale?: number;
  motionBucket?: number;
  precision?: string;
  extraParameters?: Record<string, unknown>;
}

export interface GenerationSubmission {
  jobId: string;
  externalPromptId: string;
  status: 'queued' | 'preparing';
  submittedAt: Date;
}

export interface GenerationStatus {
  jobId: string;
  status: 'queued' | 'preparing' | 'loading_model' | 'denoising' | 'decoding_vae' | 'encoding_video' | 'completed' | 'failed' | 'cancelled';
  progressPercent: number;
  currentStep: number;
  totalSteps: number;
  currentStage: string;
  message?: string;
  error?: string;
  executionTimeMs?: number;
}

export interface GenerationResult {
  jobId: string;
  outputVideoPath: string;
  outputThumbnailPath?: string;
  mimeType: string;
  fileSizeBytes: number;
  durationSeconds: number;
  width: number;
  height: number;
  frameCount: number;
  frameRate: number;
}

export interface VideoGenerationProvider {
  id: string;
  name: string;
  isAvailable(): Promise<boolean>;
  getCapabilities(modelId: string): Promise<ModelCapabilities>;
  generate(request: VideoGenerationRequest): Promise<GenerationSubmission>;
  getStatus(jobId: string): Promise<GenerationStatus>;
  cancel(jobId: string): Promise<void>;
  getResult(jobId: string): Promise<GenerationResult>;
}
