import json
import sys

with open('backend/src/config/model-registry.json', 'r') as f:
    models = json.load(f)

# Models to add or update
new_models = [
    {
        "id": "wan-2.2-ti2v-5b",
        "name": "Wan 2.2 TI2V-5B (Unified T2V & I2V)",
        "version": "2.2",
        "family": "Wan 2.2",
        "description": "Unified text-to-video and image-to-video 5B parameter Diffusion Transformer from Alibaba. Purpose-engineered for 24GB GPUs and 32GB Mac Studio Unified Memory with offloading. First pick for Ravn's GPU worker.",
        "provider": "local",
        "backend": "comfyui",
        "adapterId": "wan22-ti2v-adapter",
        "workflowTemplate": "wan22_ti2v_5b.json",
        "license": "Apache 2.0 (Open Weights)",
        "licenseUrl": "https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B",
        "commercialUseAllowed": True,
        "minimumMemoryGB": 16,
        "recommendedMemoryGB": 24,
        "hardwareTargets": [
            "apple-silicon-mps",
            "nvidia-cuda",
            "cpu-fallback"
        ],
        "capabilities": {
            "supportedModes": [
                "text-to-video",
                "image-to-video"
            ],
            "resolutions": [
                {
                    "id": "1280x720-16-9",
                    "label": "1280 × 720 (16:9 HD)",
                    "width": 1280,
                    "height": 720,
                    "aspectRatio": "16:9",
                    "recommended": True
                },
                {
                    "id": "1024x576-16-9",
                    "label": "1024 × 576 (16:9 Cinema)",
                    "width": 1024,
                    "height": 576,
                    "aspectRatio": "16:9",
                    "recommended": False
                },
                {
                    "id": "720x1280-9-16",
                    "label": "720 × 1280 (9:16 Portrait)",
                    "width": 720,
                    "height": 1280,
                    "aspectRatio": "9:16",
                    "recommended": False
                }
            ],
            "frameRates": [24, 25, 30],
            "defaultFrameRate": 24,
            "minFrames": 72,
            "maxFrames": 240,
            "defaultFrames": 97,
            "frameStep": 24,
            "supportedPrecisions": ["bf16", "fp8_e4m3fn"],
            "defaultPrecision": "fp8_e4m3fn",
            "supportsSeed": True,
            "supportsNegativePrompt": True,
            "supportsMotionBucket": True,
            "supportsSTG": False,
            "recommendedSteps": 30,
            "minSteps": 15,
            "maxSteps": 50,
            "recommendedCfg": 3.0,
            "minCfg": 1.0,
            "maxCfg": 7.0
        },
        "artifacts": [],
        "isDefault": False,
        "enabled": True,
        "installed": True,
        "diskSizeBytes": 0,
        "pricingTier": "free-open-source",
        "pricingEstimate": "100% Free • Open Weights Download",
        "requiresApiKey": False,
        "badge": "FREE • 5B TI2V UNIFIED"
    },
    {
        "id": "wan-2.2-14b",
        "name": "Wan 2.2 14B Cinema (Flagship)",
        "version": "2.2",
        "family": "Wan 2.2",
        "description": "Premier 14-billion parameter open-weights video diffusion transformer. Highest photorealism, subsurface skin scattering, and complex multi-shot human kinetics for large GPU workers.",
        "provider": "local",
        "backend": "comfyui",
        "adapterId": "wan22-adapter",
        "workflowTemplate": "wan22_14b.json",
        "license": "Apache 2.0 (Open Weights)",
        "licenseUrl": "https://github.com/Wan-Video/Wan2.2",
        "commercialUseAllowed": True,
        "minimumMemoryGB": 24,
        "recommendedMemoryGB": 32,
        "hardwareTargets": [
            "nvidia-cuda",
            "apple-silicon-mps"
        ],
        "capabilities": {
            "supportedModes": [
                "text-to-video",
                "image-to-video"
            ],
            "resolutions": [
                {
                    "id": "1920x1080-16-9",
                    "label": "1920 × 1080 (16:9 Full HD)",
                    "width": 1920,
                    "height": 1080,
                    "aspectRatio": "16:9",
                    "recommended": True
                },
                {
                    "id": "1280x720-16-9",
                    "label": "1280 × 720 (16:9 HD)",
                    "width": 1280,
                    "height": 720,
                    "aspectRatio": "16:9",
                    "recommended": False
                }
            ],
            "frameRates": [24, 30],
            "defaultFrameRate": 24,
            "minFrames": 97,
            "maxFrames": 480,
            "defaultFrames": 97,
            "frameStep": 24,
            "supportedPrecisions": ["bf16", "fp8_e4m3fn"],
            "defaultPrecision": "fp8_e4m3fn",
            "supportsSeed": True,
            "supportsNegativePrompt": True,
            "supportsMotionBucket": True,
            "supportsSTG": False,
            "recommendedSteps": 30,
            "minSteps": 20,
            "maxSteps": 50,
            "recommendedCfg": 3.0,
            "minCfg": 1.0,
            "maxCfg": 7.0
        },
        "artifacts": [],
        "isDefault": False,
        "enabled": True,
        "installed": True,
        "diskSizeBytes": 0,
        "pricingTier": "free-open-source",
        "pricingEstimate": "100% Free • Open Weights Download",
        "requiresApiKey": False,
        "badge": "FREE • 14B HOLLYWOOD"
    },
    {
        "id": "ltx-2.5",
        "name": "LTX-2.5 (Native Synchronized Audio DiT)",
        "version": "2.5",
        "family": "LTX Video",
        "description": "Groundbreaking video generation architecture from Lightricks with native synchronized audio generation directly in latent space. Synthesizes dialogue, Foley sound, and cinematic motion simultaneously.",
        "provider": "local",
        "backend": "comfyui",
        "adapterId": "ltx-audio-adapter",
        "workflowTemplate": "ltx25_audio.json",
        "license": "Open-Weights Research / Commercial License Check",
        "licenseUrl": "https://github.com/Lightricks/LTX-2",
        "commercialUseAllowed": True,
        "minimumMemoryGB": 12,
        "recommendedMemoryGB": 16,
        "hardwareTargets": [
            "apple-silicon-mps",
            "nvidia-cuda"
        ],
        "capabilities": {
            "supportedModes": [
                "text-to-video",
                "image-to-video"
            ],
            "resolutions": [
                {
                    "id": "1280x720-16-9",
                    "label": "1280 × 720 (16:9 HD)",
                    "width": 1280,
                    "height": 720,
                    "aspectRatio": "16:9",
                    "recommended": True
                },
                {
                    "id": "768x512-16-9",
                    "label": "768 × 512 (16:9 Landscape)",
                    "width": 768,
                    "height": 512,
                    "aspectRatio": "16:9",
                    "recommended": False
                }
            ],
            "frameRates": [24, 25, 30],
            "defaultFrameRate": 24,
            "minFrames": 97,
            "maxFrames": 240,
            "defaultFrames": 97,
            "frameStep": 24,
            "supportedPrecisions": ["fp16", "bf16"],
            "defaultPrecision": "fp16",
            "supportsSeed": True,
            "supportsNegativePrompt": True,
            "supportsMotionBucket": True,
            "supportsSTG": False,
            "recommendedSteps": 25,
            "minSteps": 15,
            "maxSteps": 40,
            "recommendedCfg": 3.0,
            "minCfg": 1.0,
            "maxCfg": 6.0
        },
        "artifacts": [],
        "isDefault": False,
        "enabled": True,
        "installed": True,
        "diskSizeBytes": 0,
        "pricingTier": "free-open-source",
        "pricingEstimate": "100% Free • Open Weights Download",
        "requiresApiKey": False,
        "badge": "FREE • NATIVE AUDIO DiT"
    },
    {
        "id": "hunyuan-video-1.5",
        "name": "HunyuanVideo 1.5 (Tencent Cinema DiT)",
        "version": "1.5",
        "family": "HunyuanVideo",
        "description": "Tencent's upgraded 1.5 cinema-grade multimodal architecture with dual-stream attention, native high-dynamic motion, and superior human facial consistency.",
        "provider": "local",
        "backend": "comfyui",
        "adapterId": "hunyuan-adapter",
        "workflowTemplate": "hunyuan_video_15.json",
        "license": "Tencent Hunyuan Community License",
        "licenseUrl": "https://github.com/Tencent-Hunyuan/HunyuanVideo-1.5",
        "commercialUseAllowed": True,
        "minimumMemoryGB": 18,
        "recommendedMemoryGB": 32,
        "hardwareTargets": [
            "nvidia-cuda",
            "apple-silicon-mps"
        ],
        "capabilities": {
            "supportedModes": [
                "text-to-video",
                "image-to-video"
            ],
            "resolutions": [
                {
                    "id": "1280x720-16-9",
                    "label": "1280 × 720 (16:9 HD)",
                    "width": 1280,
                    "height": 720,
                    "aspectRatio": "16:9",
                    "recommended": True
                },
                {
                    "id": "960x544-16-9",
                    "label": "960 × 544 (16:9)",
                    "width": 960,
                    "height": 544,
                    "aspectRatio": "16:9",
                    "recommended": False
                }
            ],
            "frameRates": [24, 30],
            "defaultFrameRate": 24,
            "minFrames": 97,
            "maxFrames": 240,
            "defaultFrames": 97,
            "frameStep": 24,
            "supportedPrecisions": ["bf16", "fp8_e4m3fn"],
            "defaultPrecision": "fp8_e4m3fn",
            "supportsSeed": True,
            "supportsNegativePrompt": True,
            "supportsMotionBucket": True,
            "supportsSTG": False,
            "recommendedSteps": 30,
            "minSteps": 20,
            "maxSteps": 50,
            "recommendedCfg": 3.0,
            "minCfg": 1.0,
            "maxCfg": 7.0
        },
        "artifacts": [],
        "isDefault": False,
        "enabled": True,
        "installed": True,
        "diskSizeBytes": 0,
        "pricingTier": "free-open-source",
        "pricingEstimate": "100% Free • Open Weights Download",
        "requiresApiKey": False,
        "badge": "FREE • HUNYUAN 1.5"
    },
    {
        "id": "flux-1-schnell",
        "name": "FLUX.1 Schnell (Photoreal Keyframe & Portrait)",
        "version": "1.0",
        "family": "FLUX.1",
        "description": "12B parameter 4-step rectified flow transformer under Apache 2.0 by Black Forest Labs. Generates hyper-realistic human character portraits, master reference keyframes, and scene concepts for I2V video conditioning.",
        "provider": "local",
        "backend": "comfyui",
        "adapterId": "flux-adapter",
        "workflowTemplate": "flux1_schnell.json",
        "license": "Apache 2.0 (Open Weights)",
        "licenseUrl": "https://huggingface.co/black-forest-labs/FLUX.1-schnell",
        "commercialUseAllowed": True,
        "minimumMemoryGB": 12,
        "recommendedMemoryGB": 16,
        "hardwareTargets": [
            "apple-silicon-mps",
            "nvidia-cuda"
        ],
        "capabilities": {
            "supportedModes": [
                "text-to-video",
                "image-to-video"
            ],
            "resolutions": [
                {
                    "id": "1024x1024-1-1",
                    "label": "1024 × 1024 (1:1 Keyframe)",
                    "width": 1024,
                    "height": 1024,
                    "aspectRatio": "1:1",
                    "recommended": True
                },
                {
                    "id": "1280x720-16-9",
                    "label": "1280 × 720 (16:9 Cinema)",
                    "width": 1280,
                    "height": 720,
                    "aspectRatio": "16:9",
                    "recommended": False
                }
            ],
            "frameRates": [24],
            "defaultFrameRate": 24,
            "minFrames": 4,
            "maxFrames": 97,
            "defaultFrames": 97,
            "frameStep": 24,
            "supportedPrecisions": ["fp8_e4m3fn", "bf16"],
            "defaultPrecision": "fp8_e4m3fn",
            "supportsSeed": True,
            "supportsNegativePrompt": False,
            "supportsMotionBucket": False,
            "supportsSTG": False,
            "recommendedSteps": 4,
            "minSteps": 4,
            "maxSteps": 8,
            "recommendedCfg": 1.0,
            "minCfg": 1.0,
            "maxCfg": 2.5
        },
        "artifacts": [],
        "isDefault": False,
        "enabled": True,
        "installed": True,
        "diskSizeBytes": 0,
        "pricingTier": "free-open-source",
        "pricingEstimate": "100% Free • Apache 2.0 Open Weights",
        "requiresApiKey": False,
        "badge": "FREE • FLUX 4-STEP"
    },
    {
        "id": "kokoro-82m",
        "name": "Kokoro 82M (Neural Voice & Dialogue Engine)",
        "version": "1.0",
        "family": "Speech & Audio",
        "description": "Ultra-realistic 82M open-source neural TTS engine by Hexgrad. Delivers authentic human conversational nuances, actor monologue delivery, and natural emotional cadence for video dialogue.",
        "provider": "local",
        "backend": "comfyui",
        "adapterId": "kokoro-adapter",
        "workflowTemplate": "kokoro_tts.json",
        "license": "Apache 2.0 (Open Weights)",
        "licenseUrl": "https://huggingface.co/hexgrad/Kokoro-82M",
        "commercialUseAllowed": True,
        "minimumMemoryGB": 2,
        "recommendedMemoryGB": 4,
        "hardwareTargets": [
            "apple-silicon-mps",
            "nvidia-cuda",
            "cpu-fallback"
        ],
        "capabilities": {
            "supportedModes": [
                "text-to-video",
                "image-to-video"
            ],
            "resolutions": [
                {
                    "id": "1280x720-16-9",
                    "label": "1280 × 720 (16:9 Audio Track)",
                    "width": 1280,
                    "height": 720,
                    "aspectRatio": "16:9",
                    "recommended": True
                }
            ],
            "frameRates": [24],
            "defaultFrameRate": 24,
            "minFrames": 97,
            "maxFrames": 768,
            "defaultFrames": 97,
            "frameStep": 24,
            "supportedPrecisions": ["fp16", "fp32"],
            "defaultPrecision": "fp16",
            "supportsSeed": True,
            "supportsNegativePrompt": False,
            "supportsMotionBucket": False,
            "supportsSTG": False,
            "recommendedSteps": 15,
            "minSteps": 10,
            "maxSteps": 25,
            "recommendedCfg": 1.0,
            "minCfg": 1.0,
            "maxCfg": 2.0
        },
        "artifacts": [],
        "isDefault": False,
        "enabled": True,
        "installed": True,
        "diskSizeBytes": 0,
        "pricingTier": "free-open-source",
        "pricingEstimate": "100% Free • Open Weights Apache 2.0",
        "requiresApiKey": False,
        "badge": "FREE • 82M NEURAL TTS"
    }
]

# Insert after cinematic-photorealism-engine (index 1)
# Filter out existing with same IDs to avoid duplicate
existing_ids = {m['id'] for m in new_models}
filtered_models = [m for m in models if m['id'] not in existing_ids]

# Find index of cinematic-photorealism-engine
insert_idx = 1
for i, m in enumerate(filtered_models):
    if m['id'] == 'cinematic-photorealism-engine':
        insert_idx = i + 1
        break

for m in reversed(new_models):
    filtered_models.insert(insert_idx, m)

with open('backend/src/config/model-registry.json', 'w') as f:
    json.dump(filtered_models, f, indent=2)

with open('backend/dist/config/model-registry.json', 'w') as f:
    json.dump(filtered_models, f, indent=2)

print('Updated model-registry.json successfully. Total models:', len(filtered_models))

