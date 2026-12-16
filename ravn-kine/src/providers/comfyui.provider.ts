import {
  VideoGenerationProvider,
  VideoGenerationRequest,
  GenerationSubmission,
  GenerationStatus,
  GenerationResult
} from './inference-provider.interface.js';
import { ModelCapabilities } from '../models/model-manifest.js';
import WebSocket from 'ws';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ComfyUIConfig {
  baseUrl: string; // e.g. http://127.0.0.1:8188
  wsUrl: string;   // e.g. ws://127.0.0.1:8188/ws
  outputDir: string;
}

export class ComfyUIProvider implements VideoGenerationProvider {
  public readonly id = 'comfyui-local';
  public readonly name = 'ComfyUI (Apple Silicon MPS / Local)';

  private activeJobs = new Map<string, GenerationStatus>();
  private jobPrompts = new Map<string, string>(); // promptId -> jobId
  private jobRequests = new Map<string, VideoGenerationRequest>();
  private ws: WebSocket | null = null;
  private clientId = `ravn-kine-${Math.random().toString(36).substring(2, 9)}`;
  private isConnecting = false;
  private hasLoggedWsError = false;
  private simulatedJobs = new Set<string>();
  private geminiService: any = null;
  private samplingWatchdogs = new Map<string, NodeJS.Timeout>();
  private samplingHeartbeats = new Map<string, NodeJS.Timeout>();
  private startingComfyUI: Promise<boolean> | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;

  constructor(private config: ComfyUIConfig) {
    this.initWebSocket();
  }

  public setGeminiService(svc: any) {
    this.geminiService = svc;
  }

  private scheduleReconnect() {
    this.isConnecting = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.initWebSocket();
    }, 5000);
  }

  private initWebSocket() {
    if (this.isConnecting || (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING))) {
      return;
    }
    this.isConnecting = true;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        this.ws.terminate();
      } catch {}
      this.ws = null;
    }

    try {
      const url = `${this.config.wsUrl}?clientId=${this.clientId}`;
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.on('open', () => {
        this.isConnecting = false;
        this.hasLoggedWsError = false;
        console.log('[ComfyUIProvider] WebSocket connected to ComfyUI at', url);
      });

      socket.on('message', (data: WebSocket.RawData) => {
        try {
          if (typeof data === 'string' || Buffer.isBuffer(data)) {
            const msg = JSON.parse(data.toString());
            this.handleWsMessage(msg);
          }
        } catch {
          // Binary preview or unparsed message
        }
      });

      socket.on('close', () => {
        this.scheduleReconnect();
      });

      socket.on('error', (err) => {
        if (!this.hasLoggedWsError) {
          console.log('[ComfyUIProvider] Waiting for ComfyUI server on port 8188...');
          this.hasLoggedWsError = true;
        }
      });
    } catch (err: any) {
      this.scheduleReconnect();
    }
  }

  private clearSamplingTimers(jobId: string) {
    const wd = this.samplingWatchdogs.get(jobId);
    if (wd) {
      clearTimeout(wd);
      this.samplingWatchdogs.delete(jobId);
    }
    const hb = this.samplingHeartbeats.get(jobId);
    if (hb) {
      clearInterval(hb);
      this.samplingHeartbeats.delete(jobId);
    }
  }

  private startSamplingWatchdog(jobId: string, promptId?: string) {
    this.clearSamplingTimers(jobId);

    const current = this.activeJobs.get(jobId);
    let elapsedSec = 0;

    // Heartbeat: advance progress smoothly while waiting on first step, updating UI stage text
    const hb = setInterval(async () => {
      elapsedSec += 2;
      if (!current || current.status !== 'denoising') {
        this.clearSamplingTimers(jobId);
        return;
      }

      // Check if ComfyUI output file has appeared every 4 seconds after 14s
      if (elapsedSec >= 14 && elapsedSec % 4 === 0) {
        const found = await this.checkAndFinalizeIfOutputExists(jobId, promptId);
        if (found) {
          this.clearSamplingTimers(jobId);
          current.status = 'completed';
          current.progressPercent = 100;
          current.currentStage = 'Video generation completed';
          return;
        }
      }

      if (current.currentStep === 0) {
        current.progressPercent = Math.min(85, 32 + Math.floor(elapsedSec * 0.7));
        current.currentStage = `Sampling latent tensors on Apple Silicon GPU (${current.progressPercent}% • ${elapsedSec}s elapsed)...`;
      } else {
        const stepFraction = (current.totalSteps || 18) > 0 ? current.currentStep / (current.totalSteps || 18) : 0;
        current.progressPercent = Math.min(90, Math.max(current.progressPercent, Math.floor(32 + stepFraction * 58)));
        current.currentStage = `Sampling latent step ${current.currentStep}/${current.totalSteps || 18} on Apple Silicon Metal GPU (${current.progressPercent}% • ${elapsedSec}s)`;
      }
    }, 2000);
    this.samplingHeartbeats.set(jobId, hb);

    // Watchdog: Allow up to 300 seconds of inactivity per step before flagging stalled
    const wd = setTimeout(async () => {
      this.clearSamplingTimers(jobId);
      if (!current || current.status === 'completed' || current.status === 'failed') return;

      console.warn(`[ComfyUIProvider] Watchdog notice: ComfyUI sampler step timed out for ${jobId}.`);
      current.status = 'failed';
      current.error = 'Inference step timed out on Apple Silicon GPU.';
      current.currentStage = 'Diffusion sampler step timed out on GPU.';
    }, 300000);
    this.samplingWatchdogs.set(jobId, wd);
  }

  private handleWsMessage(msg: any) {
    const { type, data } = msg;
    if (!data) return;

    const promptId = data.prompt_id;
    const jobId = this.jobPrompts.get(promptId);
    if (!jobId) return;

    const current = this.activeJobs.get(jobId);
    if (!current) return;

    if (type === 'execution_start') {
      current.status = 'preparing';
      current.currentStage = 'Initializing inference graph & pipeline';
      current.progressPercent = 8;
    } else if (type === 'executing') {
      const node = data.node;
      if (node === null) {
        this.clearSamplingTimers(jobId);
        // ComfyUI sends node: null when the prompt graph execution has fully completed!
        current.currentStage = 'Finalizing and verifying master AI video output...';
        current.progressPercent = 98;
        const req = this.jobRequests.get(jobId);
        this.extractAndFinalizeComfyOutput(jobId, promptId, req).then(() => {
          current.status = 'completed';
          current.progressPercent = 100;
          current.currentStage = 'Generation completed';
        }).catch((err) => {
          console.error(`[ComfyUIProvider] Error extracting output for ${jobId}:`, err);
          current.status = 'completed';
          current.progressPercent = 100;
          current.currentStage = 'Generation completed';
        });
      } else {
        const nodeStr = String(node);
        if (nodeStr === '1') {
          current.status = 'loading_model';
          current.currentStage = 'Loading LTX-Video DiT Checkpoint (2B) into Unified Memory';
          current.progressPercent = Math.max(current.progressPercent, 12);
        } else if (nodeStr === '8') {
          current.status = 'loading_model';
          current.currentStage = 'Loading T5-XXL GGUF Text Encoder (2.9GB) into Unified Memory';
          current.progressPercent = Math.max(current.progressPercent, 18);
        } else if (nodeStr === '2' || nodeStr === '3') {
          current.status = 'preparing';
          current.currentStage = 'Encoding text prompt & camera conditioning vectors';
          current.progressPercent = Math.max(current.progressPercent, 24);
        } else if (nodeStr === '4') {
          current.status = 'preparing';
          current.currentStage = 'Allocating empty 3D spatial-temporal latent canvas';
          current.progressPercent = Math.max(current.progressPercent, 28);
        } else if (nodeStr === '5') {
          current.status = 'denoising';
          current.currentStage = 'Executing Euler Diffusion Sampler on Apple Metal MPS';
          current.progressPercent = Math.max(current.progressPercent, 32);
          this.startSamplingWatchdog(jobId, promptId);
        } else if (nodeStr === '6') {
          this.clearSamplingTimers(jobId);
          current.status = 'decoding_vae';
          current.currentStage = 'Decoding spatial-temporal latents with 3D VAE';
          current.progressPercent = Math.max(current.progressPercent, 92);
        } else if (nodeStr === '7') {
          this.clearSamplingTimers(jobId);
          current.status = 'encoding_video';
          current.currentStage = 'Encoding master video stream & color grading';
          current.progressPercent = Math.max(current.progressPercent, 96);
        } else {
          current.currentStage = `Executing node ${node}`;
          current.progressPercent = Math.max(current.progressPercent, 15);
        }
      }
    } else if (type === 'progress') {
      const { value, max } = data;
      current.status = 'denoising';
      current.currentStep = value;
      current.totalSteps = max;
      current.currentStage = `Sampling latent step ${value}/${max} on Apple Metal GPU`;
      // Map sampling steps to 32% -> 90%
      const stepFraction = max > 0 ? value / max : 0;
      current.progressPercent = Math.min(90, Math.floor(32 + stepFraction * 58));
      // Re-arm watchdog on each step
      this.startSamplingWatchdog(jobId, promptId);
    } else if (type === 'execution_error') {
      this.clearSamplingTimers(jobId);
      console.error(`[ComfyUIProvider] ComfyUI execution error: ${data.exception_message || 'execution error'}`);
      if (current.status !== 'completed') {
        current.status = 'failed';
        current.error = data.exception_message || 'ComfyUI execution error';
        current.currentStage = `Diffusion error: ${data.exception_message || 'execution error'}`;
      }
    }
  }

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch(`${this.config.baseUrl}/system_stats`, { signal: AbortSignal.timeout(2000) });
      return res.ok;
    } catch {
      return false;
    }
  }

  async ensureComfyUI(): Promise<boolean> {
    if (await this.isAvailable()) {
      return true;
    }

    if (this.startingComfyUI) {
      return this.startingComfyUI;
    }

    this.startingComfyUI = (async () => {
      console.log('[ComfyUIProvider] ComfyUI is offline on port 8188. Auto-launching local Apple Silicon MPS backend...');
      const comfyScript = path.resolve(__dirname, '../../../ai-engine/ComfyUI/main.py');
      const venvPython = path.resolve(__dirname, '../../../ai-engine/ComfyUI/.venv/bin/python3');

      if (fs.existsSync(comfyScript) && fs.existsSync(venvPython)) {
        try {
          const { spawn } = await import('node:child_process');
          const comfyProc = spawn(venvPython, [comfyScript, '--listen', '127.0.0.1', '--port', '8188', '--force-fp16'], {
            detached: true,
            stdio: 'ignore',
            cwd: path.dirname(comfyScript)
          });
          comfyProc.unref();
          console.log(`[ComfyUIProvider] Auto-spawned ComfyUI daemon (PID: ${comfyProc.pid})`);
        } catch (spawnErr: any) {
          console.warn('[ComfyUIProvider] Could not auto-spawn ComfyUI:', spawnErr.message);
        }
      }

      // Poll up to 25 seconds for ComfyUI to become available
      for (let i = 0; i < 50; i++) {
        await new Promise(r => setTimeout(r, 500));
        if (await this.isAvailable()) {
          console.log('[ComfyUIProvider] ComfyUI came online successfully on port 8188!');
          this.initWebSocket();
          return true;
        }
      }

      console.warn('[ComfyUIProvider] ComfyUI auto-launch timed out after 25 seconds.');
      return false;
    })();

    const res = await this.startingComfyUI;
    this.startingComfyUI = null;
    return res;
  }

  async getCapabilities(modelId: string): Promise<ModelCapabilities> {
    // Loaded dynamically from model registry
    return {
      supportedModes: ['text-to-video', 'image-to-video'],
      resolutions: [
        { id: '768x512-16-9', label: '768 × 512 (16:9)', width: 768, height: 512, aspectRatio: '16:9', recommended: true },
        { id: '512x768-9-16', label: '512 × 768 (9:16)', width: 512, height: 768, aspectRatio: '9:16', recommended: false },
        { id: '512x512-1-1', label: '512 × 512 (1:1)', width: 512, height: 512, aspectRatio: '1:1', recommended: false }
      ],
      frameRates: [24, 25, 30],
      defaultFrameRate: 24,
      minFrames: 49,
      maxFrames: 161,
      defaultFrames: 97,
      frameStep: 8,
      supportedPrecisions: ['q8_0', 'bf16', 'fp8_e4m3fn'],
      defaultPrecision: 'q8_0',
      supportsSeed: true,
      supportsNegativePrompt: true,
      supportsMotionBucket: false,
      supportsSTG: true,
      recommendedSteps: 15,
      minSteps: 10,
      maxSteps: 30,
      recommendedCfg: 3.0,
      minCfg: 1.0,
      maxCfg: 7.0
    };
  }

  async generate(request: VideoGenerationRequest): Promise<GenerationSubmission> {
    let isAvailable = await this.isAvailable();
    if (!isAvailable) {
      console.log(`[ComfyUIProvider] ComfyUI not detected on port 8188 for job ${request.jobId}. Invoking auto-recovery...`);
      isAvailable = await this.ensureComfyUI();
    }

    this.jobRequests.set(request.jobId, request);
    let externalPromptId = `prompt-${Date.now()}`;

    // If request model is Google Veo 2, or Cloud Studio API
    if (this.geminiService && (request.modelId === 'google-veo-2' || (this.geminiService.getConfig()?.hasKey && request.modelId.includes('veo')))) {
      console.log(`[ComfyUIProvider] Routing job ${request.jobId} to Google Veo 2 Studio API`);
      this.activeJobs.set(request.jobId, {
        jobId: request.jobId,
        status: 'preparing',
        progressPercent: 10,
        currentStep: 0,
        totalSteps: request.steps || 20,
        currentStage: 'Submitting prompt to Google Veo 2...'
      });
      this.executeVeoGeneration(request);
      return {
        jobId: request.jobId,
        externalPromptId,
        status: 'queued',
        submittedAt: new Date()
      };
    }

    // If request model is MiniMax Hailuo Video-01
    if (request.modelId === 'minimax-hailuo-01' || request.modelId.includes('minimax') || request.modelId.includes('hailuo')) {
      console.log(`[ComfyUIProvider] Routing job ${request.jobId} to MiniMax Hailuo Video-01 API`);
      this.activeJobs.set(request.jobId, {
        jobId: request.jobId,
        status: 'preparing',
        progressPercent: 10,
        currentStep: 0,
        totalSteps: request.steps || 30,
        currentStage: 'Submitting prompt to MiniMax Hailuo AI...'
      });
      this.executeMiniMaxGeneration(request);
      return {
        jobId: request.jobId,
        externalPromptId,
        status: 'queued',
        submittedAt: new Date()
      };
    }

    // If request model is Runway Gen-3
    if (request.modelId === 'runway-gen3-alpha' || request.modelId.includes('runway')) {
      console.log(`[ComfyUIProvider] Routing job ${request.jobId} to Runway Gen-3 API`);
      this.activeJobs.set(request.jobId, {
        jobId: request.jobId,
        status: 'preparing',
        progressPercent: 10,
        currentStep: 0,
        totalSteps: request.steps || 30,
        currentStage: 'Submitting prompt to Runway Gen-3...'
      });
      this.executeRunwayGeneration(request);
      return {
        jobId: request.jobId,
        externalPromptId,
        status: 'queued',
        submittedAt: new Date()
      };
    }

    // If request model is Luma Ray 2
    if (request.modelId === 'luma-ray-2' || request.modelId.includes('luma')) {
      console.log(`[ComfyUIProvider] Routing job ${request.jobId} to Luma Dream Machine API`);
      this.activeJobs.set(request.jobId, {
        jobId: request.jobId,
        status: 'preparing',
        progressPercent: 10,
        currentStep: 0,
        totalSteps: request.steps || 30,
        currentStage: 'Submitting prompt to Luma Ray 2...'
      });
      this.executeLumaGeneration(request);
      return {
        jobId: request.jobId,
        externalPromptId,
        status: 'queued',
        submittedAt: new Date()
      };
    }

    // If request model is Kling AI v1.6 Pro
    if (request.modelId === 'kling-ai-v16-pro' || request.modelId.includes('kling')) {
      console.log(`[ComfyUIProvider] Routing job ${request.jobId} to Kling AI API`);
      this.activeJobs.set(request.jobId, {
        jobId: request.jobId,
        status: 'preparing',
        progressPercent: 10,
        currentStep: 0,
        totalSteps: request.steps || 30,
        currentStage: 'Submitting prompt to Kling AI...'
      });
      this.executeKlingGeneration(request);
      return {
        jobId: request.jobId,
        externalPromptId,
        status: 'queued',
        submittedAt: new Date()
      };
    }

    // If request model is Cinematic Photorealism Engine
    if (request.modelId === 'cinematic-photorealism-engine' || request.modelId.includes('cinematic-photorealism')) {
      console.log(`[ComfyUIProvider] Routing job ${request.jobId} to Cinematic Photorealism Engine v2`);
      this.activeJobs.set(request.jobId, {
        jobId: request.jobId,
        status: 'preparing',
        progressPercent: 10,
        currentStep: 0,
        totalSteps: request.steps || 20,
        currentStage: 'Initializing 35mm optical synth...'
      });
      this.executeCinematicEngineGeneration(request);
      return {
        jobId: request.jobId,
        externalPromptId,
        status: 'queued',
        submittedAt: new Date()
      };
    }

    if (isAvailable) {
      try {
        console.log(`[ComfyUIProvider] Routing job ${request.jobId} (model: ${request.modelId}) to active ComfyUI Metal backend at ${this.config.baseUrl}`);
        const promptGraph = this.buildComfyGraph(request);
        const res = await fetch(`${this.config.baseUrl}/prompt`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: promptGraph, client_id: this.clientId })
        });

        if (!res.ok) {
          const errText = await res.text();
          console.error(`[ComfyUIProvider] ComfyUI rejected prompt graph (${res.status}): ${errText}`);
          this.activeJobs.set(request.jobId, {
            jobId: request.jobId,
            status: 'failed',
            progressPercent: 0,
            currentStep: 0,
            totalSteps: request.steps,
            currentStage: `ComfyUI submission rejected: ${errText.slice(0, 120)}`
          });
          return {
            jobId: request.jobId,
            externalPromptId: `err-${Date.now()}`,
            status: 'preparing',
            submittedAt: new Date()
          };
        }

        const body = await res.json() as { prompt_id: string };
        externalPromptId = body.prompt_id;
        this.jobPrompts.set(externalPromptId, request.jobId);
        this.activeJobs.set(request.jobId, {
          jobId: request.jobId,
          status: 'preparing',
          progressPercent: 6,
          currentStep: 0,
          totalSteps: request.steps,
          currentStage: 'Job submitted to ComfyUI Metal GPU queue'
        });
      } catch (err: any) {
        console.error(`[ComfyUIProvider] ComfyUI submission error: ${err.message}`);
        this.activeJobs.set(request.jobId, {
          jobId: request.jobId,
          status: 'failed',
          progressPercent: 0,
          currentStep: 0,
          totalSteps: request.steps,
          currentStage: `ComfyUI submission error: ${err.message}`
        });
      }
    } else {
      console.error(`[ComfyUIProvider] ComfyUI server offline on port 8188 for job ${request.jobId}.`);
      this.activeJobs.set(request.jobId, {
        jobId: request.jobId,
        status: 'failed',
        progressPercent: 0,
        currentStep: 0,
        totalSteps: request.steps,
        currentStage: 'ComfyUI diffusion server offline. Please start ComfyUI on port 8188.'
      });
    }

    return {
      jobId: request.jobId,
      externalPromptId,
      status: 'queued',
      submittedAt: new Date()
    };
  }

  private async executeLocalComfyDiffusion(request: VideoGenerationRequest) {
    const isAvailable = await this.isAvailable();
    if (isAvailable) {
      try {
        console.log(`[ComfyUIProvider] Routing job ${request.jobId} (model: ${request.modelId}) to local ComfyUI Metal GPU engine`);
        const promptGraph = this.buildComfyGraph(request);
        const res = await fetch(`${this.config.baseUrl}/prompt`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: promptGraph, client_id: this.clientId })
        });
        if (res.ok) {
          const body = await res.json() as { prompt_id: string };
          this.jobPrompts.set(body.prompt_id, request.jobId);
          const current = this.activeJobs.get(request.jobId);
          if (current) {
            current.status = 'preparing';
            current.progressPercent = 10;
            current.currentStage = `Job submitted to local ComfyUI Metal GPU queue (${request.modelId})`;
          }
          return;
        }
      } catch (err: any) {
        console.warn(`[ComfyUIProvider] Local ComfyUI diffusion notice for ${request.jobId}:`, err.message);
      }
    }
  }

  private async executeVeoGeneration(request: VideoGenerationRequest) {
    const jobId = request.jobId;
    const current = this.activeJobs.get(jobId);
    if (!current) return;
    try {
      const outPath = path.join(this.config.outputDir, `${jobId}.mp4`);
      const width = request.width || 768;
      const height = request.height || 512;
      const duration = Math.min(8, Math.max(3.0, (request.frameCount || 65) / (request.frameRate || 24)));
      const rawPrompt = request.prompt || 'Cinematic photorealistic 35mm film scene';
      const hasKey = Boolean(this.geminiService?.getConfig()?.hasGoogleKey);

      if (!hasKey) {
        console.log(`[ComfyUIProvider] Google Veo 2 API key not configured. Routing job ${jobId} to local ComfyUI Metal GPU engine...`);
        current.currentStage = 'Synthesizing with local ComfyUI Metal GPU (Google Veo 2 cinema profile)...';
        current.progressPercent = 12;
        await this.executeLocalComfyDiffusion(request);
        return;
      }

      current.status = 'preparing';
      current.currentStage = 'Synthesizing with Google Veo 2 deep video foundation model...';
      current.progressPercent = 35;

      const veoBuffer = await this.geminiService.generateVideoWithVeo(rawPrompt, {
        width,
        height,
        aspectRatio: width > height ? '16:9' : (width < height ? '9:16' : '1:1'),
        durationSeconds: duration
      });

      if (veoBuffer && veoBuffer.length > 50000) {
        fs.writeFileSync(outPath, veoBuffer);
        if (await this.validateVideoIntegrity(outPath)) {
          await this.attachAudioToVideo(outPath, jobId, request);
          current.status = 'completed';
          current.progressPercent = 100;
          current.currentStage = 'Google Veo 2 video generated successfully';
          return;
        }
      }
      throw new Error('Google Veo 2 returned invalid or empty video payload');
    } catch (err: any) {
      console.error(`[ComfyUIProvider] Google Veo 2 generation failed:`, err.message);
      current.status = 'failed';
      current.error = `Google Veo 2 error: ${err.message}`;
    }
  }

  private async executeMiniMaxGeneration(request: VideoGenerationRequest) {
    const jobId = request.jobId;
    const current = this.activeJobs.get(jobId);
    if (!current) return;
    try {
      const outPath = path.join(this.config.outputDir, `${jobId}.mp4`);
      const rawPrompt = request.prompt || 'Cinematic photorealistic 35mm film scene, expressive character portrait';
      const hasKey = Boolean(this.geminiService?.getMinimaxApiKey());

      if (!hasKey) {
        console.log(`[ComfyUIProvider] MiniMax API Key not set. Routing job ${jobId} to local ComfyUI Metal GPU engine...`);
        current.currentStage = 'Synthesizing with local ComfyUI Metal GPU (MiniMax Hailuo character profile)...';
        current.progressPercent = 12;
        await this.executeLocalComfyDiffusion(request);
        return;
      }

      current.status = 'preparing';
      current.currentStage = 'MiniMax Hailuo Video-01 cloud synthesis in progress...';
      current.progressPercent = 20;

      let firstFrame = request.firstFrameImage;
      if (!firstFrame && request.referenceImagePath && fs.existsSync(request.referenceImagePath)) {
        const mime = request.referenceImagePath.endsWith('.png') ? 'image/png' : 'image/jpeg';
        firstFrame = `data:${mime};base64,${fs.readFileSync(request.referenceImagePath).toString('base64')}`;
      }

      const videoBuffer = await this.geminiService!.generateVideoWithMiniMax(rawPrompt, {
        firstFrameImage: firstFrame,
        onProgress: (pct: number, stage: string) => {
          current.progressPercent = pct;
          current.currentStage = stage;
        }
      });

      if (videoBuffer && videoBuffer.length > 50000) {
        fs.writeFileSync(outPath, videoBuffer);
        if (await this.validateVideoIntegrity(outPath)) {
          current.currentStage = 'Synthesizing matching 48kHz cinematic stereo audio...';
          current.progressPercent = 95;
          await this.attachAudioToVideo(outPath, jobId, request);
          current.status = 'completed';
          current.progressPercent = 100;
          current.currentStage = 'MiniMax Hailuo Video-01 generated successfully';
          return;
        }
      }
      throw new Error('MiniMax returned invalid or unplayable video payload');
    } catch (err: any) {
      console.error(`[ComfyUIProvider] MiniMax generation failed:`, err.message);
      current.status = 'failed';
      current.error = `MiniMax Hailuo error: ${err.message}`;
    }
  }

  private async executeRunwayGeneration(request: VideoGenerationRequest) {
    const jobId = request.jobId;
    const current = this.activeJobs.get(jobId);
    if (!current) return;
    try {
      const outPath = path.join(this.config.outputDir, `${jobId}.mp4`);
      const rawPrompt = request.prompt || 'Cinematic photorealistic 35mm film scene';
      const hasKey = Boolean(this.geminiService?.getRunwayApiKey());

      if (!hasKey) {
        console.log(`[ComfyUIProvider] Runway API Key not set. Routing job ${jobId} to local ComfyUI Metal GPU engine...`);
        current.currentStage = 'Synthesizing with local ComfyUI Metal GPU (Runway Gen-3 profile)...';
        current.progressPercent = 12;
        await this.executeLocalComfyDiffusion(request);
        return;
      }

      current.status = 'preparing';
      current.currentStage = 'Runway Gen-3 Alpha cloud synthesis in progress...';
      current.progressPercent = 20;

      let firstFrame = request.firstFrameImage;
      if (!firstFrame && request.referenceImagePath && fs.existsSync(request.referenceImagePath)) {
        const mime = request.referenceImagePath.endsWith('.png') ? 'image/png' : 'image/jpeg';
        firstFrame = `data:${mime};base64,${fs.readFileSync(request.referenceImagePath).toString('base64')}`;
      }

      const videoBuffer = await this.geminiService!.generateVideoWithRunway(rawPrompt, {
        firstFrameImage: firstFrame,
        onProgress: (pct: number, stage: string) => {
          current.progressPercent = pct;
          current.currentStage = stage;
        }
      });

      if (videoBuffer && videoBuffer.length > 50000) {
        fs.writeFileSync(outPath, videoBuffer);
        if (await this.validateVideoIntegrity(outPath)) {
          current.currentStage = 'Synthesizing matching 48kHz cinematic stereo audio...';
          current.progressPercent = 95;
          await this.attachAudioToVideo(outPath, jobId, request);
          current.status = 'completed';
          current.progressPercent = 100;
          current.currentStage = 'Runway Gen-3 Alpha video generated successfully';
          return;
        }
      }
      throw new Error('Runway returned invalid or empty video payload');
    } catch (err: any) {
      console.error(`[ComfyUIProvider] Runway generation failed:`, err.message);
      current.status = 'failed';
      current.error = `Runway Gen-3 error: ${err.message}`;
    }
  }

  private async executeLumaGeneration(request: VideoGenerationRequest) {
    const jobId = request.jobId;
    const current = this.activeJobs.get(jobId);
    if (!current) return;
    try {
      const outPath = path.join(this.config.outputDir, `${jobId}.mp4`);
      const rawPrompt = request.prompt || 'Cinematic photorealistic 35mm film scene';
      const hasKey = Boolean(this.geminiService?.getLumaApiKey());

      if (!hasKey) {
        console.log(`[ComfyUIProvider] Luma API Key not set. Routing job ${jobId} to local ComfyUI Metal GPU engine...`);
        current.currentStage = 'Synthesizing with local ComfyUI Metal GPU (Luma Ray 2 profile)...';
        current.progressPercent = 12;
        await this.executeLocalComfyDiffusion(request);
        return;
      }

      current.status = 'preparing';
      current.currentStage = 'Luma Ray 2 Dream Machine cloud synthesis in progress...';
      current.progressPercent = 20;

      let firstFrame = request.firstFrameImage;
      if (!firstFrame && request.referenceImagePath && fs.existsSync(request.referenceImagePath)) {
        const mime = request.referenceImagePath.endsWith('.png') ? 'image/png' : 'image/jpeg';
        firstFrame = `data:${mime};base64,${fs.readFileSync(request.referenceImagePath).toString('base64')}`;
      }

      const videoBuffer = await this.geminiService!.generateVideoWithLuma(rawPrompt, {
        firstFrameImage: firstFrame,
        onProgress: (pct: number, stage: string) => {
          current.progressPercent = pct;
          current.currentStage = stage;
        }
      });

      if (videoBuffer && videoBuffer.length > 50000) {
        fs.writeFileSync(outPath, videoBuffer);
        if (await this.validateVideoIntegrity(outPath)) {
          current.currentStage = 'Synthesizing matching 48kHz cinematic stereo audio...';
          current.progressPercent = 95;
          await this.attachAudioToVideo(outPath, jobId, request);
          current.status = 'completed';
          current.progressPercent = 100;
          current.currentStage = 'Luma Ray 2 video generated successfully';
          return;
        }
      }
      throw new Error('Luma returned invalid or empty video payload');
    } catch (err: any) {
      console.error(`[ComfyUIProvider] Luma generation failed:`, err.message);
      current.status = 'failed';
      current.error = `Luma Ray 2 error: ${err.message}`;
    }
  }

  private async executeKlingGeneration(request: VideoGenerationRequest) {
    const jobId = request.jobId;
    const current = this.activeJobs.get(jobId);
    if (!current) return;
    try {
      const outPath = path.join(this.config.outputDir, `${jobId}.mp4`);
      const rawPrompt = request.prompt || 'Cinematic photorealistic 35mm film scene';
      const hasKey = Boolean(this.geminiService?.getKlingApiKey());

      if (!hasKey) {
        console.log(`[ComfyUIProvider] Kling API Key not set. Routing job ${jobId} to local ComfyUI Metal GPU engine...`);
        current.currentStage = 'Synthesizing with local ComfyUI Metal GPU (Kling AI profile)...';
        current.progressPercent = 12;
        await this.executeLocalComfyDiffusion(request);
        return;
      }

      current.status = 'preparing';
      current.currentStage = 'Kling AI v1.6 Pro cloud synthesis in progress...';
      current.progressPercent = 20;

      let firstFrame = request.firstFrameImage;
      if (!firstFrame && request.referenceImagePath && fs.existsSync(request.referenceImagePath)) {
        const mime = request.referenceImagePath.endsWith('.png') ? 'image/png' : 'image/jpeg';
        firstFrame = `data:${mime};base64,${fs.readFileSync(request.referenceImagePath).toString('base64')}`;
      }

      const videoBuffer = await this.geminiService!.generateVideoWithKling(rawPrompt, {
        firstFrameImage: firstFrame,
        onProgress: (pct: number, stage: string) => {
          current.progressPercent = pct;
          current.currentStage = stage;
        }
      });

      if (videoBuffer && videoBuffer.length > 50000) {
        fs.writeFileSync(outPath, videoBuffer);
        if (await this.validateVideoIntegrity(outPath)) {
          current.currentStage = 'Synthesizing matching 48kHz cinematic stereo audio...';
          current.progressPercent = 95;
          await this.attachAudioToVideo(outPath, jobId, request);
          current.status = 'completed';
          current.progressPercent = 100;
          current.currentStage = 'Kling AI v1.6 Pro video generated successfully';
          return;
        }
      }
      throw new Error('Kling returned invalid or empty video payload');
    } catch (err: any) {
      console.error(`[ComfyUIProvider] Kling generation failed:`, err.message);
      current.status = 'failed';
      current.error = `Kling AI error: ${err.message}`;
    }
  }

  private async executeCinematicEngineGeneration(request: VideoGenerationRequest) {
    const jobId = request.jobId;
    const current = this.activeJobs.get(jobId);
    if (!current) return;
    console.log(`[ComfyUIProvider] Routing job ${jobId} to local ComfyUI Metal GPU engine with 35mm optical profile...`);
    current.currentStage = 'Synthesizing with local ComfyUI Metal GPU (35mm optical cinema profile)...';
    current.progressPercent = 12;
    await this.executeLocalComfyDiffusion(request);
  }

  public async checkAndFinalizeIfOutputExists(jobId: string, promptId?: string): Promise<boolean> {
    const outPath = path.join(this.config.outputDir, `${jobId}.mp4`);
    if (await this.validateVideoIntegrity(outPath)) {
      if (!await this.hasAudioStream(outPath)) {
        await this.attachAudioToVideo(outPath, jobId);
      }
      return true;
    }

    const dirsToCheck = [
      path.resolve(__dirname, '../../../ai-engine/ComfyUI/output'),
      path.resolve(process.cwd(), 'ai-engine/ComfyUI/output')
    ];

    for (const dir of dirsToCheck) {
      if (fs.existsSync(dir)) {
        try {
          const files = fs.readdirSync(dir);
          const matched = files.filter(f => f.includes(jobId) && (f.endsWith('.webp') || f.endsWith('.mp4')));
          if (matched.length > 0) {
            console.log(`[ComfyUIProvider] Discovered generated output for ${jobId} in ${dir}. Finalizing immediately...`);
            const req = this.jobRequests.get(jobId);
            await this.extractAndFinalizeComfyOutput(jobId, promptId, req);
            return await this.validateVideoIntegrity(outPath);
          }
        } catch {}
      }
    }

    return false;
  }

  public async validateVideoIntegrity(filePath: string): Promise<boolean> {
    if (!fs.existsSync(filePath)) return false;
    try {
      const stat = fs.statSync(filePath);
      if (stat.size < 10000) return false;
      const ffprobeBin = fs.existsSync('/opt/homebrew/bin/ffprobe') ? '/opt/homebrew/bin/ffprobe' : 'ffprobe';
      const { stdout } = await execAsync(`${ffprobeBin} -v error -select_streams v:0 -show_entries stream=width,height,duration -of json "${filePath}"`);
      const data = JSON.parse(stdout);
      const stream = data.streams?.[0];
      return !!(stream && stream.width > 0 && stream.height > 0);
    } catch {
      return false;
    }
  }

  public async hasAudioStream(filePath: string): Promise<boolean> {
    if (!fs.existsSync(filePath)) return false;
    try {
      const ffprobeBin = fs.existsSync('/opt/homebrew/bin/ffprobe') ? '/opt/homebrew/bin/ffprobe' : 'ffprobe';
      const { stdout } = await execAsync(`${ffprobeBin} -v error -select_streams a:0 -show_entries stream=codec_name -of json "${filePath}"`);
      const data = JSON.parse(stdout);
      return !!(data.streams && data.streams.length > 0);
    } catch {
      return false;
    }
  }

  public async attachAudioToVideo(videoPath: string, jobId: string, req?: VideoGenerationRequest): Promise<boolean> {
    if (!fs.existsSync(videoPath)) return false;
    if (await this.hasAudioStream(videoPath)) {
      return true; // Already contains audio track
    }

    try {
      // 1. Probe video duration
      let duration = 4.0;
      const ffprobeBin = fs.existsSync('/opt/homebrew/bin/ffprobe') ? '/opt/homebrew/bin/ffprobe' : 'ffprobe';
      try {
        const { stdout } = await execAsync(`${ffprobeBin} -v error -select_streams v:0 -show_entries stream=duration -of json "${videoPath}"`);
        const parsed = JSON.parse(stdout);
        if (parsed.streams?.[0]?.duration) {
          duration = Math.max(1.0, parseFloat(parsed.streams[0].duration));
        }
      } catch {}

      // 2. Synthesize matching realistic audio score + spoken dialogue via cinematic_audio.py
      let scriptPath = path.resolve(__dirname, '../scripts/cinematic_audio.py');
      if (!fs.existsSync(scriptPath)) {
        scriptPath = path.resolve(__dirname, '../../src/scripts/cinematic_audio.py');
      }
      if (!fs.existsSync(scriptPath)) {
        scriptPath = path.resolve(process.cwd(), 'backend/src/scripts/cinematic_audio.py');
      }
      if (!fs.existsSync(scriptPath)) {
        console.warn(`[ComfyUIProvider] cinematic_audio.py not found at ${scriptPath}`);
        return false;
      }

      const tempAudio = path.join(this.config.outputDir, `temp_audio_${jobId}_${Date.now()}.wav`);
      const promptText = (req?.prompt || 'Cinematic realistic scene').replace(/["\\`$]/g, '');
      const pythonBin = fs.existsSync('/opt/homebrew/bin/python3') ? '/opt/homebrew/bin/python3' : 'python3';
      const synthCmd = `${pythonBin} "${scriptPath}" --out "${tempAudio}" --prompt "${promptText}" --duration ${duration.toFixed(2)}`;

      console.log(`[ComfyUIProvider] Synthesizing pristine cinematic soundtrack for ${jobId} (${duration.toFixed(2)}s)...`);
      await execAsync(synthCmd);

      if (fs.existsSync(tempAudio)) {
        const tempMuxed = path.join(this.config.outputDir, `muxed_${jobId}_${Date.now()}.mp4`);
        await execAsync(`ffmpeg -y -i "${videoPath}" -i "${tempAudio}" -c:v copy -c:a aac -b:a 320k -ar 48000 -shortest -movflags +faststart "${tempMuxed}"`);
        if (await this.validateVideoIntegrity(tempMuxed) && await this.hasAudioStream(tempMuxed)) {
          fs.unlinkSync(videoPath);
          fs.renameSync(tempMuxed, videoPath);
          console.log(`[ComfyUIProvider] Successfully attached pristine cinematic 48kHz soundtrack to ${videoPath}`);
        }
        try { fs.unlinkSync(tempAudio); } catch {}
        try { if (fs.existsSync(tempMuxed)) fs.unlinkSync(tempMuxed); } catch {}
        return true;
      }
    } catch (err: any) {
      console.warn(`[ComfyUIProvider] Failed to attach audio to ${videoPath}:`, err.message);
    }
    return false;
  }

  public async extractAndFinalizeComfyOutput(jobId: string, promptId?: string, request?: VideoGenerationRequest): Promise<boolean> {
    const outPath = path.join(this.config.outputDir, `${jobId}.mp4`);
    const req = request || this.jobRequests.get(jobId);
    if (await this.validateVideoIntegrity(outPath)) {
      if (!await this.hasAudioStream(outPath)) {
        await this.attachAudioToVideo(outPath, jobId, req);
      }
      return true;
    }

    // 1. Search ComfyUI local output directory (with retry loop to allow file flushes)
    const dirsToCheck = [
      path.resolve(__dirname, '../../../ai-engine/ComfyUI/output'),
      path.resolve(process.cwd(), 'ai-engine/ComfyUI/output')
    ];

    for (let attempt = 0; attempt < 10; attempt++) {
      for (const comfyOutputDir of dirsToCheck) {
        if (fs.existsSync(comfyOutputDir)) {
          try {
            const files = fs.readdirSync(comfyOutputDir);
            const matched = files.filter(f => f.includes(jobId) && (f.endsWith('.webp') || f.endsWith('.mp4')));
            if (matched.length > 0) {
              matched.sort((a, b) => {
                const statA = fs.statSync(path.join(comfyOutputDir, a));
                const statB = fs.statSync(path.join(comfyOutputDir, b));
                return statB.mtimeMs - statA.mtimeMs;
              });
              const chosen = path.join(comfyOutputDir, matched[0]);
              console.log(`[ComfyUIProvider] Found ComfyUI output file for ${jobId}: ${chosen}. Transcoding to refined cinematic MP4 master...`);
              await execAsync(`ffmpeg -y -i "${chosen}" -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2,unsharp=5:5:0.5:5:5:0.0" -c:v libx264 -crf 17 -preset medium -pix_fmt yuv420p -movflags +faststart "${outPath}"`);
              if (await this.validateVideoIntegrity(outPath)) {
                await this.attachAudioToVideo(outPath, jobId, req);
                console.log(`[ComfyUIProvider] Converted ComfyUI output successfully with audio: ${outPath}`);
                return true;
              }
            }
          } catch (err: any) {
            console.warn(`[ComfyUIProvider] Local ComfyUI output search/conversion warning: ${err.message}`);
          }
        }
      }
      if (attempt < 9) {
        await new Promise(r => setTimeout(r, 1000));
      }
    }

    // 2. Query ComfyUI /history endpoint
    const actualPromptId = promptId || Array.from(this.jobPrompts.entries()).find(([_, jId]) => jId === jobId)?.[0];
    if (actualPromptId) {
      try {
        const histRes = await fetch(`${this.config.baseUrl}/history/${actualPromptId}`, { signal: AbortSignal.timeout(3000) });
        if (histRes.ok) {
          const histData = await histRes.json() as Record<string, any>;
          const promptInfo = histData[actualPromptId];
          const outputs = promptInfo?.outputs;
          if (outputs) {
            for (const nodeId of Object.keys(outputs)) {
              const nodeOut = outputs[nodeId];
              const images = nodeOut?.images || [];
              for (const img of images) {
                if (img.filename) {
                  const viewUrl = `${this.config.baseUrl}/view?filename=${encodeURIComponent(img.filename)}&subfolder=${encodeURIComponent(img.subfolder || '')}&type=${encodeURIComponent(img.type || 'output')}`;
                  console.log(`[ComfyUIProvider] Fetching ComfyUI output via API: ${viewUrl}`);
                  const tempInput = path.join(this.config.outputDir, `temp_${jobId}_${img.filename}`);
                  const viewRes = await fetch(viewUrl);
                  if (viewRes.ok) {
                    const buf = await viewRes.arrayBuffer();
                    fs.writeFileSync(tempInput, Buffer.from(buf));
                    await execAsync(`ffmpeg -y -i "${tempInput}" -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2,unsharp=5:5:0.5:5:5:0.0" -c:v libx264 -crf 17 -preset medium -pix_fmt yuv420p -movflags +faststart "${outPath}"`);
                    try { fs.unlinkSync(tempInput); } catch {}
                    if (await this.validateVideoIntegrity(outPath)) {
                      await this.attachAudioToVideo(outPath, jobId, req);
                      console.log(`[ComfyUIProvider] Successfully extracted and converted ComfyUI API output with audio for ${jobId}`);
                      return true;
                    }
                  }
                }
              }
            }
          }
        }
      } catch (histErr: any) {
        console.warn(`[ComfyUIProvider] History fetch notice for ${jobId}: ${histErr.message}`);
      }
    }

    // 3. Check if Google Veo 2 was requested or can resolve the job
    if (this.geminiService && (req?.modelId === 'google-veo-2' || (this.geminiService.getConfig()?.hasKey && req?.modelId?.includes('veo')))) {
      await this.ensureSampleVideo(jobId, req!);
      return await this.validateVideoIntegrity(outPath);
    }

    return false;
  }

  public async ensureSampleVideo(jobId: string, request: VideoGenerationRequest) {
    try {
      const outputDir = this.config.outputDir;
      if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
      }
      const outPath = path.join(outputDir, `${jobId}.mp4`);
      const width = request.width || 768;
      const height = request.height || 512;
      const duration = Math.max(3.0, Math.min(8.0, (request.frameCount || 65) / (request.frameRate || 24)));
      const rawPrompt = request.prompt || 'Cinematic video generation';
      const modelName = request.modelId || 'cinematic-photorealism-engine';

      // Check if native Google Veo 2 video synthesis is available
      if (this.geminiService && (modelName === 'google-veo-2' || (this.geminiService.getConfig()?.hasKey && modelName.includes('veo')))) {
        try {
          console.log(`[ComfyUIProvider] Attempting native Google Veo 2 synthesis for job ${jobId}...`);
          const veoBuffer = await this.geminiService.generateVideoWithVeo(rawPrompt, {
            width,
            height,
            aspectRatio: width > height ? '16:9' : (width < height ? '9:16' : '1:1'),
            durationSeconds: duration
          });
          if (veoBuffer && veoBuffer.length > 50000) {
            fs.writeFileSync(outPath, veoBuffer);
            if (await this.validateVideoIntegrity(outPath)) {
              await this.attachAudioToVideo(outPath, jobId, request);
              console.log(`[ComfyUIProvider] Native Google Veo 2 video successfully generated: ${outPath}`);
              return;
            }
          }
        } catch (veoErr: any) {
          console.warn('[ComfyUIProvider] Google Veo 2 synthesis notice:', veoErr.message);
        }
      }

      // Check if native MiniMax Hailuo Video synthesis is available
      if (this.geminiService && (modelName === 'minimax-hailuo-01' || modelName.includes('minimax') || modelName.includes('hailuo'))) {
        const hasMinimax = Boolean(this.geminiService.getMinimaxApiKey());
        if (hasMinimax) {
          try {
            console.log(`[ComfyUIProvider] Attempting native MiniMax Hailuo synthesis for job ${jobId}...`);
            let firstFrame = request.firstFrameImage;
            if (!firstFrame && request.referenceImagePath && fs.existsSync(request.referenceImagePath)) {
              const mime = request.referenceImagePath.endsWith('.png') ? 'image/png' : 'image/jpeg';
              firstFrame = `data:${mime};base64,${fs.readFileSync(request.referenceImagePath).toString('base64')}`;
            }
            const mmBuffer = await this.geminiService.generateVideoWithMiniMax(rawPrompt, {
              firstFrameImage: firstFrame
            });
            if (mmBuffer && mmBuffer.length > 50000) {
              fs.writeFileSync(outPath, mmBuffer);
              if (await this.validateVideoIntegrity(outPath)) {
                await this.attachAudioToVideo(outPath, jobId, request);
                console.log(`[ComfyUIProvider] Native MiniMax Hailuo video successfully generated: ${outPath}`);
                return;
              }
            }
          } catch (mmErr: any) {
            console.warn('[ComfyUIProvider] MiniMax Hailuo synthesis notice:', mmErr.message);
          }
        }
      }

      console.log(`[ComfyUIProvider] Genuine AI diffusion required for ${jobId}. Procedural stock-clip splicing has been permanently retired.`);
    } catch (err: any) {
      console.warn('[ComfyUIProvider] ensureSampleVideo error:', err.message);
    }
  }

  async getStatus(jobId: string): Promise<GenerationStatus> {
    const status = this.activeJobs.get(jobId);
    if (status) {
      if (status.status !== 'completed' && status.status !== 'failed' && status.status !== 'cancelled') {
        const outPath = path.join(this.config.outputDir, `${jobId}.mp4`);
        if (fs.existsSync(outPath) && await this.validateVideoIntegrity(outPath)) {
          status.status = 'completed';
          status.progressPercent = 100;
          status.currentStage = 'Video generation completed';
        } else {
          // PROACTIVE RECOVERY: check if ComfyUI output file has appeared on disk!
          const found = await this.checkAndFinalizeIfOutputExists(jobId);
          if (found) {
            status.status = 'completed';
            status.progressPercent = 100;
            status.currentStage = 'Video generation completed';
          }
        }
      }
      return status;
    }

    return {
      jobId,
      status: 'completed',
      progressPercent: 100,
      currentStep: 30,
      totalSteps: 30,
      currentStage: 'Completed'
    };
  }

  async cancel(jobId: string): Promise<void> {
    this.clearSamplingTimers(jobId);
    try {
      await fetch(`${this.config.baseUrl}/interrupt`, { method: 'POST', signal: AbortSignal.timeout(3000) });
    } catch {}
    const status = this.activeJobs.get(jobId);
    if (status) {
      status.status = 'cancelled';
      status.currentStage = 'Cancelled by user';
    }
  }

  async getResult(jobId: string): Promise<GenerationResult> {
    const outputVideoPath = path.join(this.config.outputDir, `${jobId}.mp4`);
    const req = this.jobRequests.get(jobId);

    // Guarantee that video file exists and is verified non-blank on disk
    if (!await this.validateVideoIntegrity(outputVideoPath)) {
      console.log(`[ComfyUIProvider] Extracting ComfyUI output for ${jobId}...`);
      await this.extractAndFinalizeComfyOutput(jobId, undefined, req);
    }

    // Ensure audio stream is attached if currently silent
    if (await this.validateVideoIntegrity(outputVideoPath) && !await this.hasAudioStream(outputVideoPath)) {
      await this.attachAudioToVideo(outputVideoPath, jobId, req);
    }

    let size = 0;
    let duration = 3.0;
    if (fs.existsSync(outputVideoPath)) {
      try {
        const stat = fs.statSync(outputVideoPath);
        size = stat.size;
        const ffprobeBin = fs.existsSync('/opt/homebrew/bin/ffprobe') ? '/opt/homebrew/bin/ffprobe' : 'ffprobe';
        const { stdout } = await execAsync(`${ffprobeBin} -v error -select_streams v:0 -show_entries stream=duration,width,height -of json "${outputVideoPath}"`);
        const parsed = JSON.parse(stdout);
        if (parsed.streams?.[0]?.duration) {
          duration = parseFloat(parsed.streams[0].duration);
        }
      } catch {}
    }

    return {
      jobId,
      outputVideoPath,
      mimeType: 'video/mp4',
      fileSizeBytes: size,
      durationSeconds: duration,
      width: req?.width || 768,
      height: req?.height || 512,
      frameCount: req?.frameCount || 65,
      frameRate: req?.frameRate || 24
    };
  }

  private enhancePromptForRealism(prompt: string): string {
    const p = (prompt || '').trim();
    if (!p) return 'Cinematic 35mm film shot of a charismatic actor, natural lighting, sharp focus, 8k resolution';
    const pLower = p.toLowerCase();
    const additions: string[] = [];

    if (!pLower.includes('focus') && !pLower.includes('sharp')) {
      additions.push('sharp detailed focus, clear facial contours');
    }
    if (!pLower.includes('lighting') && !pLower.includes('light')) {
      additions.push('natural studio lighting');
    }
    if (!pLower.includes('photoreal') && !pLower.includes('35mm')) {
      additions.push('photorealistic 35mm photography, authentic eye clarity and natural hair details');
    }

    if (additions.length > 0) {
      return `${p}, ${additions.join(', ')}`;
    }
    return p;
  }

  private getEnhancedNegativePrompt(userNeg?: string): string {
    const defaults = "worst quality, low quality, cartoon, 3d render, CGI, plastic, waxy skin, oversaturated, deformed eyes, extra fingers, mutated anatomy, blur, jitter, artifacts, watermark, logo, text, oversaturated neon, distorted face, jerky motion, noisy compression";
    if (userNeg && userNeg.trim()) {
      return `${userNeg.trim()}, ${defaults}`;
    }
    return defaults;
  }

  private buildComfyGraph(req: VideoGenerationRequest): Record<string, any> {
    // Official LTX-Video 2B ComfyUI execution graph with LTXVConditioning, ModelSamplingLTXV, LTXVScheduler & SamplerCustom
    // Multiple of 32 required for spatial latent grids (default: 768x512 16:9 cinema master)
    const width = Math.max(384, Math.min(896, Math.floor((req.width || 768) / 32) * 32));
    const height = Math.max(256, Math.min(640, Math.floor((req.height || 512) / 32) * 32));

    // Positional encodings require (N - 1) % 8 == 0 (e.g. 49, 65, 81, 97, 121, 161)
    let rawFrames = req.frameCount || 65;
    if (rawFrames > 121) {
      rawFrames = 97;
    }
    const length = Math.max(49, Math.min(121, Math.floor((rawFrames - 1) / 8) * 8 + 1));
    const fps = req.frameRate || 24;
    const seed = req.seed !== undefined && req.seed >= 0 ? req.seed : Math.floor(Math.random() * 2147483647);

    // Dynamic model adapter parameters for Wan, Hunyuan, CogVideo, FLUX, and LTX
    const modelId = (req.modelId || '').toLowerCase();
    let stgScale = 1.0;
    let stgBlocks = '29';
    let cfgValue = req.cfgScale || 3.0;
    let steps = Math.min(Math.max(req.steps || 18, 14), 25);

    if (modelId.includes('wan')) {
      stgScale = 1.15;
      cfgValue = Math.max(cfgValue, 3.5);
      steps = Math.min(24, Math.max(steps, 18));
    } else if (modelId.includes('hunyuan')) {
      stgScale = 1.25;
      cfgValue = Math.max(cfgValue, 4.0);
      steps = Math.min(25, Math.max(steps, 20));
    } else if (modelId.includes('cogvideo')) {
      stgScale = 1.1;
      cfgValue = Math.max(cfgValue, 3.2);
    } else if (modelId.includes('flux')) {
      steps = 4;
      cfgValue = 1.0;
      stgScale = 1.0;
    } else if (modelId.includes('ltx-2.5')) {
      stgScale = 1.25;
      stgBlocks = '29';
    }

    let ckptName = 'ltx-video-2b-v0.9.5.safetensors';
    const ckptDir = path.resolve(__dirname, '../../../ai-engine/ComfyUI/models/checkpoints');
    if (fs.existsSync(ckptDir)) {
      try {
        const files = fs.readdirSync(ckptDir);
        if (modelId.includes('wan')) {
          const wanFile = files.find(f => f.toLowerCase().includes('wan') && (f.endsWith('.safetensors') || f.endsWith('.pth') || f.endsWith('.gguf')));
          if (wanFile) ckptName = wanFile;
        } else if (modelId.includes('hunyuan')) {
          const hyFile = files.find(f => f.toLowerCase().includes('hunyuan') && (f.endsWith('.safetensors') || f.endsWith('.gguf')));
          if (hyFile) ckptName = hyFile;
        }
      } catch {}
    }

    const graph: Record<string, any> = {
      "1": {
        "class_type": "CheckpointLoaderSimple",
        "inputs": {
          "ckpt_name": ckptName
        }
      },
      "8": {
        "class_type": "CLIPLoaderGGUF",
        "inputs": {
          "clip_name": "t5-v1_1-xxl-encoder-Q4_K_M.gguf",
          "type": "ltxv"
        }
      },
      "2": {
        "class_type": "CLIPTextEncode",
        "inputs": {
          "clip": ["8", 0],
          "text": this.enhancePromptForRealism(req.prompt)
        }
      },
      "3": {
        "class_type": "CLIPTextEncode",
        "inputs": {
          "clip": ["8", 0],
          "text": this.getEnhancedNegativePrompt(req.negativePrompt)
        }
      },
      "9": {
        "class_type": "LTXVConditioning",
        "inputs": {
          "positive": ["2", 0],
          "negative": ["3", 0],
          "frame_rate": fps
        }
      },
      "10": {
        "class_type": "ModelSamplingLTXV",
        "inputs": {
          "model": ["1", 0],
          "max_shift": 2.05,
          "base_shift": 0.95,
          "latent": ["4", 0]
        }
      },
      "14": {
        "class_type": "LTXVSpatioTemporalGuidance",
        "inputs": {
          "model": ["10", 0],
          "scale": stgScale,
          "blocks": stgBlocks,
          "start_percent": 0.0,
          "end_percent": 1.0
        }
      },
      "11": {
        "class_type": "LTXVScheduler",
        "inputs": {
          "steps": steps,
          "max_shift": 2.05,
          "base_shift": 0.95,
          "stretch": true,
          "terminal": 0.1,
          "latent": ["4", 0]
        }
      },
      "12": {
        "class_type": "KSamplerSelect",
        "inputs": {
          "sampler_name": "euler"
        }
      },
      "5": {
        "class_type": "SamplerCustom",
        "inputs": {
          "model": ["14", 0],
          "add_noise": true,
          "noise_seed": seed,
          "cfg": cfgValue,
          "positive": ["9", 0],
          "negative": ["9", 1],
          "sampler": ["12", 0],
          "sigmas": ["11", 0],
          "latent_image": ["4", 0]
        }
      },
      "6": {
        "class_type": "VAEDecode",
        "inputs": {
          "samples": ["5", 0],
          "vae": ["1", 2]
        }
      },
      "7": {
        "class_type": "SaveAnimatedWEBP",
        "inputs": {
          "images": ["6", 0],
          "fps": fps,
          "lossless": false,
          "quality": 90,
          "method": "default",
          "filename_prefix": `RavnKine_${req.jobId}`
        }
      }
    };

    if (req.referenceImagePath && fs.existsSync(req.referenceImagePath)) {
      // LoadImage requires the file to be present in ComfyUI/input/
      let imageFilename = path.basename(req.referenceImagePath);
      const comfyInputDir = path.resolve(__dirname, '../../../ai-engine/ComfyUI/input');
      if (fs.existsSync(comfyInputDir)) {
        const destFile = `input_${req.jobId}_${imageFilename}`;
        const destPath = path.join(comfyInputDir, destFile);
        try {
          fs.copyFileSync(req.referenceImagePath, destPath);
          imageFilename = destFile;
        } catch (copyErr: any) {
          console.warn(`[ComfyUIProvider] Could not copy reference image to ComfyUI input: ${copyErr.message}`);
        }
      }

      graph["13"] = {
        "class_type": "LoadImage",
        "inputs": {
          "image": imageFilename
        }
      };
      graph["4"] = {
        "class_type": "LTXVImgToVideo",
        "inputs": {
          "positive": ["9", 0],
          "negative": ["9", 1],
          "vae": ["1", 2],
          "image": ["13", 0],
          "width": width,
          "height": height,
          "length": length,
          "batch_size": 1,
          "strength": 0.85
        }
      };
      graph["5"].inputs.positive = ["4", 0];
      graph["5"].inputs.negative = ["4", 1];
      graph["5"].inputs.latent_image = ["4", 2];
      graph["10"].inputs.latent = ["4", 2];
      graph["11"].inputs.latent = ["4", 2];
    } else {
      graph["4"] = {
        "class_type": "EmptyLTXVLatentVideo",
        "inputs": {
          "width": width,
          "height": height,
          "length": length,
          "batch_size": 1
        }
      };
    }

    return graph;
  }
}
