import { z } from 'zod';

export const GenerationModeSchema = z.enum([
  'text-to-video',
  'image-to-video',
  'video-to-video'
]);
export type GenerationMode = z.infer<typeof GenerationModeSchema>;

export const HardwareTargetSchema = z.enum([
  'apple-silicon-mps',
  'apple-silicon-mlx',
  'nvidia-cuda',
  'cpu-fallback',
  'cloud-gpu'
]);
export type HardwareTarget = z.infer<typeof HardwareTargetSchema>;

export const ModelPrecisionSchema = z.enum([
  'fp32',
  'fp16',
  'bf16',
  'fp8_e4m3fn',
  'q8_0',
  'q4_k_m',
  'q4_0'
]);
export type ModelPrecision = z.infer<typeof ModelPrecisionSchema>;

export const AspectRatioSchema = z.enum([
  '16:9',
  '9:16',
  '1:1',
  '4:3',
  '3:4',
  '21:9'
]);
export type AspectRatio = z.infer<typeof AspectRatioSchema>;

export const ResolutionSpecSchema = z.object({
  id: z.string(),
  label: z.string(),
  width: z.number(),
  height: z.number(),
  aspectRatio: AspectRatioSchema,
  recommended: z.boolean().default(false)
});
export type ResolutionSpec = z.infer<typeof ResolutionSpecSchema>;

export const ModelCapabilitiesSchema = z.object({
  supportedModes: z.array(GenerationModeSchema),
  resolutions: z.array(ResolutionSpecSchema),
  frameRates: z.array(z.number()),
  defaultFrameRate: z.number().default(24),
  minFrames: z.number().default(25),
  maxFrames: z.number().default(121),
  defaultFrames: z.number().default(97),
  frameStep: z.number().default(8), // e.g. LTX requires (8k + 1) frames: 49, 65, 81, 97, etc.
  supportedPrecisions: z.array(ModelPrecisionSchema),
  defaultPrecision: ModelPrecisionSchema,
  supportsSeed: z.boolean().default(true),
  supportsNegativePrompt: z.boolean().default(true),
  supportsMotionBucket: z.boolean().default(false),
  supportsSTG: z.boolean().default(false), // Spatiotemporal Guidance
  recommendedSteps: z.number().default(30),
  minSteps: z.number().default(15),
  maxSteps: z.number().default(50),
  recommendedCfg: z.number().default(3.0),
  minCfg: z.number().default(1.0),
  maxCfg: z.number().default(10.0)
});
export type ModelCapabilities = z.infer<typeof ModelCapabilitiesSchema>;

export const ArtifactFileSchema = z.object({
  fileName: z.string(),
  targetDirectory: z.string(), // e.g. 'models/checkpoints', 'models/diffusion_models', 'models/unet', 'models/text_encoders'
  downloadUrl: z.string().url(),
  sizeBytes: z.number(),
  sha256: z.string().optional()
});
export type ArtifactFile = z.infer<typeof ArtifactFileSchema>;

export const ModelManifestSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string().min(1),
  family: z.string().min(1),
  description: z.string(),
  provider: z.enum(['local', 'cloud-gpu']),
  backend: z.enum(['comfyui', 'mlx-native', 'diffusers-native']),
  adapterId: z.string(),
  workflowTemplate: z.string(), // template JSON filename in ai-engine/workflows
  license: z.string(),
  licenseUrl: z.string().optional(),
  commercialUseAllowed: z.boolean().default(false),
  minimumMemoryGB: z.number(),
  recommendedMemoryGB: z.number(),
  hardwareTargets: z.array(HardwareTargetSchema),
  capabilities: ModelCapabilitiesSchema,
  artifacts: z.array(ArtifactFileSchema),
  isDefault: z.boolean().default(false),
  enabled: z.boolean().default(false),
  installed: z.boolean().default(false),
  diskSizeBytes: z.number().default(0),
  pricingTier: z.enum(['free-open-source', 'paid-commercial-api']).default('free-open-source'),
  pricingEstimate: z.string().optional(),
  requiresApiKey: z.boolean().default(false),
  apiKeyConfigField: z.string().optional(),
  badge: z.string().optional()
});
export type ModelManifest = z.infer<typeof ModelManifestSchema>;
