import path from 'node:path';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';

const execFileAsync = promisify(execFile);

export interface GeminiConfig {
  apiKey?: string;
  openrouterApiKey?: string;
  openrouterModel?: string;
  klingApiKey?: string;
  runwayApiKey?: string;
  lumaApiKey?: string;
  minimaxApiKey?: string;
  elevenlabsApiKey?: string;
  defaultModel: string;
  temperature: number;
  previewModeForPaidModels?: boolean;
}

export interface EnhancedPromptResult {
  originalPrompt: string;
  enhancedPrompt: string;
  cameraMotion: string;
  lighting: string;
  aspectRatioRecommendation: string;
  tags: string[];
  isGeminiPowered: boolean;
}

export interface ArgonTreatment {
  id: string;
  styleName: string;
  badge: string;
  icon: string;
  description: string;
  prompt: string;
  cameraMotion: 'static' | 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'tilt_up' | 'tilt_down' | 'drone_orbit';
  opticalLens: '24mm Wide' | '35mm Anamorphic' | '50mm Prime' | '85mm Portrait';
  aspectRatio: '16:9' | '9:16' | '1:1' | '4:3';
  lighting: string;
  colorGrade: string;
}

export interface ArgonDirectingResponse {
  concept: string;
  treatments: ArgonTreatment[];
  smartModifierChips: string[];
  isGeminiPowered: boolean;
}

export interface GeneratedMovieScript {
  title: string;
  logline: string;
  genre: string;
  soundtrack: 'cyberpunk_synth' | 'cosmic_ambience' | 'epic_orchestral' | 'dark_ambient' | 'none';
  scenes: Array<{
    title: string;
    prompt: string;
    cameraMotion: 'fpv_rush' | 'orbit' | 'zoom_in' | 'pan_left' | 'pan_right' | 'tilt_up' | 'static';
    duration: number;
    transition: 'fade' | 'fadeblack' | 'wipeleft' | 'wiperight' | 'radial' | 'cut';
    subtitle: string;
    modelId?: string;
  }>;
  isGeminiPowered: boolean;
}

export class GeminiService {
  private configFilePath: string;
  private config: GeminiConfig = {
    defaultModel: 'gemini-2.0-flash',
    temperature: 0.7,
    previewModeForPaidModels: true
  };
  private aiClient: GoogleGenAI | null = null;

  constructor(private storageDir: string) {
    this.configFilePath = path.join(this.storageDir, 'gemini_config.json');
    this.loadConfig();
  }

  private loadConfig() {
    try {
      if (fs.existsSync(this.configFilePath)) {
        const raw = fs.readFileSync(this.configFilePath, 'utf-8');
        const parsed = JSON.parse(raw);
        this.config = { ...this.config, ...parsed };
      }
    } catch (err) {
      console.warn('[GeminiService] Could not read config file, using defaults:', err);
    }

    const envKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (envKey && !this.config.apiKey) {
      this.config.apiKey = envKey;
    }
    if (process.env.KLING_API_KEY && !this.config.klingApiKey) {
      this.config.klingApiKey = process.env.KLING_API_KEY;
    }
    if (process.env.RUNWAY_API_KEY && !this.config.runwayApiKey) {
      this.config.runwayApiKey = process.env.RUNWAY_API_KEY;
    }
    if (process.env.LUMA_API_KEY && !this.config.lumaApiKey) {
      this.config.lumaApiKey = process.env.LUMA_API_KEY;
    }
    if (process.env.MINIMAX_API_KEY && !this.config.minimaxApiKey) {
      this.config.minimaxApiKey = process.env.MINIMAX_API_KEY;
    }
    if (process.env.ELEVENLABS_API_KEY && !this.config.elevenlabsApiKey) {
      this.config.elevenlabsApiKey = process.env.ELEVENLABS_API_KEY;
    }
    if (process.env.OPENROUTER_API_KEY && !this.config.openrouterApiKey) {
      this.config.openrouterApiKey = process.env.OPENROUTER_API_KEY;
    }
    if (!this.config.openrouterModel) {
      this.config.openrouterModel = 'deepseek/deepseek-r1:free';
    }

    if (this.config.apiKey) {
      try {
        this.aiClient = new GoogleGenAI({ apiKey: this.config.apiKey });
      } catch (e) {
        console.warn('[GeminiService] Failed to initialize GoogleGenAI client:', e);
      }
    }
  }

  public saveConfig(newConfig: Partial<GeminiConfig>) {
    this.config = { ...this.config, ...newConfig };
    try {
      fs.writeFileSync(this.configFilePath, JSON.stringify(this.config, null, 2), 'utf-8');
    } catch (err) {
      console.error('[GeminiService] Failed to write config file:', err);
    }

    if (this.config.apiKey) {
      try {
        this.aiClient = new GoogleGenAI({ apiKey: this.config.apiKey });
      } catch (e) {
        console.warn('[GeminiService] Failed to re-init GoogleGenAI client:', e);
      }
    } else {
      this.aiClient = null;
    }
  }

  public getConfig() {
    return {
      hasKey: Boolean((this.config.apiKey && this.config.apiKey.length > 5) || (this.config.openrouterApiKey && this.config.openrouterApiKey.length > 5)),
      hasGoogleKey: Boolean(this.config.apiKey && this.config.apiKey.length > 5),
      hasOpenRouterKey: Boolean(this.config.openrouterApiKey && this.config.openrouterApiKey.length > 5),
      openrouterModel: this.config.openrouterModel || 'deepseek/deepseek-r1:free',
      freeOpenRouterModels: [
        'deepseek/deepseek-r1:free',
        'meta-llama/llama-3.3-70b-instruct:free',
        'qwen/qwen-2.5-coder-32b-instruct:free',
        'google/gemini-2.0-flash-exp:free',
        'google/gemma-2-9b-it:free',
        'minimax/minimax-01'
      ],
      hasKlingKey: Boolean(this.config.klingApiKey && this.config.klingApiKey.length > 5),
      hasRunwayKey: Boolean(this.config.runwayApiKey && this.config.runwayApiKey.length > 5),
      hasLumaKey: Boolean(this.config.lumaApiKey && this.config.lumaApiKey.length > 5),
      hasMinimaxKey: Boolean(this.config.minimaxApiKey && this.config.minimaxApiKey.length > 5),
      hasElevenLabsKey: Boolean(this.config.elevenlabsApiKey && this.config.elevenlabsApiKey.length > 5),
      defaultModel: this.config.defaultModel,
      temperature: this.config.temperature,
      previewModeForPaidModels: this.config.previewModeForPaidModels ?? true
    };
  }

  public async validateOpenRouterKey(testKey: string): Promise<{ valid: boolean; message: string }> {
    try {
      const res = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { 'Authorization': `Bearer ${testKey}` },
        signal: AbortSignal.timeout(6000)
      });
      if (res.ok) {
        return { valid: true, message: 'OpenRouter verified! Access to free DeepSeek-R1, Llama 3.3, and Qwen unlocked.' };
      }
      return { valid: false, message: `OpenRouter returned status ${res.status}` };
    } catch (err: any) {
      return { valid: false, message: err?.message || 'Network error connecting to OpenRouter.' };
    }
  }

  public async callOpenRouter(
    messages: Array<{ role: string; content: string }>,
    temperature = 0.7,
    modelOverride?: string
  ): Promise<string> {
    const key = this.config.openrouterApiKey || process.env.OPENROUTER_API_KEY;
    if (!key) {
      throw new Error('OpenRouter API key not configured');
    }
    const model = modelOverride || this.config.openrouterModel || 'deepseek/deepseek-r1:free';
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
        'HTTP-Referer': 'https://ravn.kine',
        'X-Title': 'Ravn Kine AI Video Generator',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages,
        temperature
      }),
      signal: AbortSignal.timeout(25000)
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`OpenRouter (${res.status}): ${errText}`);
    }

    const data = await res.json() as any;
    return data.choices?.[0]?.message?.content || '';
  }

  private async executeWithTimeout<T>(promise: Promise<T>, timeoutMs = 5000, operationName = 'Gemini API'): Promise<T> {
    let timer: NodeJS.Timeout;
    const timeoutPromise = new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${operationName} timed out after ${timeoutMs}ms`)), timeoutMs);
    });
    try {
      const result = await Promise.race([promise, timeoutPromise]);
      clearTimeout(timer!);
      return result;
    } catch (err) {
      clearTimeout(timer!);
      throw err;
    }
  }

  public async validateKey(testKey: string): Promise<{ valid: boolean; message: string }> {
    try {
      const client = new GoogleGenAI({ apiKey: testKey });
      const response = await this.executeWithTimeout(
        client.models.generateContent({
          model: 'gemini-2.0-flash',
          contents: 'Ping test. Reply with: OK',
        }),
        5000,
        'Gemini Key Validation'
      );
      if (response && response.text) {
        return { valid: true, message: 'Google Gemini API key verified successfully!' };
      }
      return { valid: false, message: 'No response from Gemini API.' };
    } catch (err: any) {
      return { valid: false, message: err?.message || 'Invalid API key or network error.' };
    }
  }

  public async enhancePrompt(prompt: string, style = 'cinematic'): Promise<EnhancedPromptResult> {
    const trimmed = (prompt || '').trim();
    if (!trimmed) {
      return {
        originalPrompt: '',
        enhancedPrompt: 'A wide cinematic establishing shot at twilight with volumetric atmosphere and anamorphic lens flare.',
        cameraMotion: 'orbit',
        lighting: 'Golden hour twilight',
        aspectRatioRecommendation: '2.39:1',
        tags: ['cinematic', 'anamorphic', 'twilight'],
        isGeminiPowered: false
      };
    }

    if (this.config.openrouterApiKey) {
      try {
        const sys = `You are a world-class Hollywood Director of Photography and AI Cinematographer.
Transform user prompts into ultra-detailed, photorealistic video diffusion prompts for models like Wan 2.2, LTX-Video, and HunyuanVideo.
Return strict JSON:
{
  "enhancedPrompt": "...",
  "cameraMotion": "orbit" | "fpv_rush" | "zoom_in" | "pan_left" | "pan_right" | "tilt_up" | "static",
  "lighting": "...",
  "aspectRatioRecommendation": "16:9" | "2.39:1" | "9:16",
  "tags": ["tag1", "tag2"]
}`;
        const content = await this.callOpenRouter([
          { role: 'system', content: sys },
          { role: 'user', content: `Enhance this video prompt for ${style} style:\n"${trimmed}"` }
        ], this.config.temperature, this.config.openrouterModel || 'deepseek/deepseek-r1:free');

        let text = content.trim();
        if (text.startsWith('```')) {
          text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        }
        const firstBrace = text.indexOf('{');
        const lastBrace = text.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          text = text.substring(firstBrace, lastBrace + 1);
        }
        const parsed = JSON.parse(text);
        return {
          originalPrompt: trimmed,
          enhancedPrompt: parsed.enhancedPrompt || trimmed,
          cameraMotion: parsed.cameraMotion || 'zoom_in',
          lighting: parsed.lighting || 'Cinematic 35mm volumetric lighting',
          aspectRatioRecommendation: parsed.aspectRatioRecommendation || '16:9',
          tags: parsed.tags || ['cinematic', 'photorealistic', 'openrouter-free'],
          isGeminiPowered: true
        };
      } catch (err) {
        console.warn('[GeminiService] OpenRouter enhancePrompt failed, falling back to Gemini or procedural:', err);
      }
    }

    if (this.aiClient && this.config.apiKey) {
      try {
        const systemInstruction = `You are a world-class Hollywood Director of Photography and AI Cinematographer.
Your job is to transform user prompts into ultra-detailed, photorealistic video diffusion prompts for models like Google Veo 2, Wan 2.1, Kling AI, and HunyuanVideo.
Include exact specifications for:
- Camera shot (e.g. 35mm anamorphic, low-angle tracking, gimbal orbit)
- Lighting & optics (e.g. rim light, volumetric haze, god rays, shallow depth of field, f/1.8)
- Motion & physical dynamics (e.g. fluid smoke, tire screech drift, wind in hair, water ripples)
- Color grade (e.g. Kodak Vision3 500T, teal & orange, neutral film grain)

Format response as strict JSON with keys:
{
  "enhancedPrompt": "...",
  "cameraMotion": "orbit" | "fpv_rush" | "zoom_in" | "pan_left" | "pan_right" | "tilt_up" | "static",
  "lighting": "...",
  "aspectRatioRecommendation": "16:9" | "2.39:1" | "9:16",
  "tags": ["tag1", "tag2", "tag3"]
}
Ensure the prompt is vivid, visual, grounded, and maximizes temporal cohesion and photo-realism.`;

        const response = await this.executeWithTimeout(
          this.aiClient.models.generateContent({
            model: this.config.defaultModel || 'gemini-2.0-flash',
            contents: `Enhance this video prompt for ${style} style:\n"${trimmed}"`,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              temperature: this.config.temperature
            }
          }),
          15000,
          'Gemini enhancePrompt'
        );

        let text = response.text?.trim() || '';
        if (text.startsWith('```')) {
          text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        }
        const firstBrace = text.indexOf('{');
        const lastBrace = text.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          text = text.substring(firstBrace, lastBrace + 1);
        }
        const parsed = JSON.parse(text);
        return {
          originalPrompt: trimmed,
          enhancedPrompt: parsed.enhancedPrompt || trimmed,
          cameraMotion: parsed.cameraMotion || 'orbit',
          lighting: parsed.lighting || 'Cinematic volumetric lighting',
          aspectRatioRecommendation: parsed.aspectRatioRecommendation || '2.39:1',
          tags: parsed.tags || ['cinematic', 'photorealistic'],
          isGeminiPowered: true
        };
      } catch (err) {
        console.warn('[GeminiService] Gemini enhancePrompt failed, falling back to local director engine:', err);
      }
    }

    // Heuristic director engine fallback
    const cameraMotions = ['orbit', 'fpv_rush', 'zoom_in', 'pan_left', 'tilt_up'];
    const selectedMotion = cameraMotions[Math.abs(trimmed.length * 7) % cameraMotions.length];
    
    let enhanced = '';
    let lighting = 'Golden hour volumetric rim lighting with anamorphic flare';
    let ratio = '16:9';
    let tags = ['cinematic', '35mm-film', 'photorealistic'];

    const st = (style || 'cinematic').toLowerCase();
    if (st.includes('cyber') || st.includes('neon')) {
      enhanced = `35mm Panavision anamorphic film still: ${trimmed}. Drenched in luminous cyan and neon magenta reflections, volumetric rain haze, glistening wet asphalt, specular highlights, shallow depth of field (f/1.8), organic film grain, 8k documentary realism.`;
      lighting = 'High-contrast neon backlighting with cool cyan volumetric mist';
      ratio = '2.39:1';
      tags = ['cyberpunk', 'neon-noir', 'anamorphic', 'rain-reflections'];
    } else if (st.includes('nature') || st.includes('doc')) {
      enhanced = `National Geographic 8k RED cinema capture: ${trimmed}. Natural golden hour illumination, dust motes drifting through soft atmospheric sunbeams, crisp micro-contrast, ultra-realistic animal and environmental physics, master wildlife optics.`;
      lighting = 'Natural diffused golden hour sunbeams with warm ambient fill';
      ratio = '16:9';
      tags = ['nature-documentary', 'natural-sunlight', '8k-red', 'wildlife-optics'];
    } else if (st.includes('anime') || st.includes('shonen')) {
      enhanced = `High-budget cinematic anime film keyframe: ${trimmed}. Dynamic perspective angles, vibrant saturated lighting, hand-drawn background detail, fluid cel-animation physics, glowing particle energy accents.`;
      lighting = 'Vibrant cel-shaded key lighting with dramatic ambient backlight';
      ratio = '16:9';
      tags = ['anime-cinema', 'vibrant-cel', 'kinetic-angles', 'particle-fx'];
    } else if (st.includes('horror') || st.includes('dark') || st.includes('thriller')) {
      enhanced = `Atmospheric dark suspense 35mm film still: ${trimmed}. Low-key chiaroscuro lighting, deep brooding shadows, cold ambient fog, subtle silhouette rim illumination, eerie vintage halation, Kodak Double-X high contrast.`;
      lighting = 'Low-key chiaroscuro with cold volumetric rim shadows';
      ratio = '2.39:1';
      tags = ['dark-suspense', 'chiaroscuro', 'noir-shadows', 'kodak-double-x'];
    } else if (st.includes('vintage') || st.includes('1970')) {
      enhanced = `1970s Panavision Technicolor film still: ${trimmed}. Warm amber halation, natural vintage film grain, soft lens vignette, muted retro color palette, classic Hollywood cinematic texture.`;
      lighting = 'Warm incandescent tungsten and golden vintage halation';
      ratio = '16:9';
      tags = ['1970s-vintage', 'technicolor', 'amber-halation', 'kodak-5207'];
    } else {
      enhanced = `35mm anamorphic film still, wide cinematic Panavision framing: ${trimmed}. Masterful volumetric atmosphere with subtle mist, natural specular rim highlights, soft depth of field (f/2.0), realistic physics and motion blur, analog cinema grain, 8k documentary clarity.`;
      lighting = 'Golden hour volumetric rim lighting with anamorphic flare';
      ratio = '2.39:1';
      tags = ['cinematic', '35mm-film', 'photorealistic', 'anamorphic'];
    }

    return {
      originalPrompt: trimmed,
      enhancedPrompt: enhanced,
      cameraMotion: selectedMotion,
      lighting,
      aspectRatioRecommendation: ratio,
      tags,
      isGeminiPowered: false
    };
  }

  public async generateArgonDirectingTreatments(concept: string, modelId = ''): Promise<ArgonDirectingResponse> {
    const rawConcept = (concept || '').trim() || 'A high-stakes cinematic vision in motion';

    if (this.config.openrouterApiKey) {
      try {
        const sys = `You are Google Argon & DeepSeek-R1 AI Directing Studio Co-Pilot for Ravn Kine.
Given a raw scene concept, generate 3 distinctly styled, production-grade Hollywood Directorial Treatments for video diffusion models (Wan 2.2, LTX-Video, HunyuanVideo).
Treatment 1: "Ultra-Photoreal 35mm Cinema" (Panavision lens, realistic lighting, documentary naturalism).
Treatment 2: "High-Octane Kinetic Action" (Dynamic camera movement, FPV or tracking, bold contrast, fast pacing).
Treatment 3: "Atmospheric & Ethereal Wonder" (Volumetric haze, artistic focal framing, emotional lighting, anamorphic flares).

Output valid JSON:
{
  "treatments": [
    {
      "id": "photoreal_cinema",
      "styleName": "Ultra-Photoreal 35mm Cinema",
      "badge": "HOLLYWOOD 35MM",
      "icon": "movie_filter",
      "description": "Short 1-sentence directorial vision",
      "prompt": "Detailed multi-sentence prompt with lens, lighting, subject action, physical dynamics, and Kodak/Arri color science",
      "cameraMotion": "static" | "zoom_in" | "zoom_out" | "pan_left" | "pan_right" | "tilt_up" | "tilt_down" | "drone_orbit",
      "opticalLens": "24mm Wide" | "35mm Anamorphic" | "50mm Prime" | "85mm Portrait",
      "aspectRatio": "16:9" | "9:16" | "1:1" | "4:3",
      "lighting": "Lighting description",
      "colorGrade": "Color grade profile"
    }
  ],
  "smartModifierChips": ["+ 35mm Anamorphic Flare", "+ Golden Hour Rim Light", "+ Volumetric Fog", "+ FPV Drone Sweep", "+ Shallow Depth f/1.4", "+ Analog Film Grain"]
}`;
        const content = await this.callOpenRouter([
          { role: 'system', content: sys },
          { role: 'user', content: `Generate 3 rich Argon Directorial Treatments and 6 smart modifier chips for this concept: "${rawConcept}" tailored for model "${modelId || 'Wan 2.2 / LTX-Video'}".` }
        ], 0.8, this.config.openrouterModel || 'deepseek/deepseek-r1:free');

        let text = content.trim();
        if (text.startsWith('```')) {
          text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        }
        const firstBrace = text.indexOf('{');
        const lastBrace = text.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          text = text.substring(firstBrace, lastBrace + 1);
        }
        const parsed = JSON.parse(text);
        if (parsed.treatments && Array.isArray(parsed.treatments) && parsed.treatments.length >= 2) {
          return {
            concept: rawConcept,
            treatments: parsed.treatments,
            smartModifierChips: parsed.smartModifierChips || [
              '+ 35mm Anamorphic Flare',
              '+ Golden Hour Rim Light',
              '+ Volumetric Fog & Rain',
              '+ FPV Drone Sweep',
              '+ Shallow Depth f/1.4',
              '+ Kodak Vision3 Grain'
            ],
            isGeminiPowered: true
          };
        }
      } catch (err) {
        console.warn('[GeminiService] OpenRouter Argon treatments failed, checking Gemini or procedural:', err);
      }
    }

    if (this.aiClient && this.config.apiKey) {
      try {
        const systemInstruction = `You are Google Argon & ChatGPT's Lead AI Cinematographer and Creative Director.
Your task is to take any raw video concept and generate 3 rich, distinctly styled Hollywood Directorial Treatments for video diffusion models (Google Veo 2, Wan 2.1, Kling AI, LTX-Video).
Treatment 1 must be "Ultra-Photoreal 35mm Cinema" (Panavision lens, realistic lighting, documentary naturalism).
Treatment 2 must be "High-Octane Kinetic Action" (Dynamic camera movement, FPV or tracking, bold contrast, fast pacing).
Treatment 3 must be "Atmospheric & Ethereal Wonder" (Volumetric haze, artistic focal framing, emotional lighting, anamorphic flares).

Output valid JSON with this schema:
{
  "treatments": [
    {
      "id": "photoreal_cinema",
      "styleName": "Ultra-Photoreal 35mm Cinema",
      "badge": "HOLLYWOOD 35MM",
      "icon": "movie_filter",
      "description": "Short 1-sentence directorial vision",
      "prompt": "Detailed multi-sentence prompt with lens, lighting, subject action, physical dynamics, and Kodak/Arri color science",
      "cameraMotion": "static" | "zoom_in" | "zoom_out" | "pan_left" | "pan_right" | "tilt_up" | "tilt_down" | "drone_orbit",
      "opticalLens": "24mm Wide" | "35mm Anamorphic" | "50mm Prime" | "85mm Portrait",
      "aspectRatio": "16:9" | "9:16" | "1:1" | "4:3",
      "lighting": "Lighting description",
      "colorGrade": "Color grade profile"
    }
  ],
  "smartModifierChips": ["+ 35mm Anamorphic Flare", "+ Golden Hour Rim Light", "+ Volumetric Fog", "+ FPV Drone Sweep", "+ Shallow Depth f/1.4", "+ Analog Film Grain"]
}`;

        const response = await this.executeWithTimeout(
          this.aiClient.models.generateContent({
            model: this.config.defaultModel || 'gemini-2.0-flash',
            contents: `Generate 3 rich Argon Directorial Treatments and 6 smart modifier chips for this concept: "${rawConcept}" tailored for model "${modelId || 'Veo 2 / LTX-Video'}".`,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              temperature: 0.8
            }
          }),
          20000,
          'Gemini generateArgonDirectingTreatments'
        );

        let text = response.text?.trim() || '';
        if (text.startsWith('```')) {
          text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        }
        const firstBrace = text.indexOf('{');
        const lastBrace = text.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          text = text.substring(firstBrace, lastBrace + 1);
        }
        const parsed = JSON.parse(text);
        if (parsed.treatments && Array.isArray(parsed.treatments) && parsed.treatments.length >= 2) {
          return {
            concept: rawConcept,
            treatments: parsed.treatments,
            smartModifierChips: parsed.smartModifierChips || [
              '+ 35mm Anamorphic Flare',
              '+ Golden Hour Rim Light',
              '+ Volumetric Fog & Rain',
              '+ FPV Drone Sweep',
              '+ Shallow Depth f/1.4',
              '+ Kodak Vision3 Grain'
            ],
            isGeminiPowered: true
          };
        }
      } catch (err) {
        console.warn('[GeminiService] Argon treatments via Gemini failed, switching to local reasoning engine:', err);
      }
    }

    return this.generateProceduralArgonTreatments(rawConcept, modelId);
  }

  private generateProceduralArgonTreatments(concept: string, modelId: string): ArgonDirectingResponse {
    const p = concept.toLowerCase();

    let isCyber = p.includes('cyber') || p.includes('neon') || p.includes('matrix') || p.includes('tokyo') || p.includes('future') || p.includes('ai') || p.includes('robot');
    let isSamurai = p.includes('samurai') || p.includes('katana') || p.includes('ronin') || p.includes('sword') || p.includes('temple');
    let isCar = p.includes('car') || p.includes('drift') || p.includes('racing') || p.includes('speed') || p.includes('highway') || p.includes('supercar');
    let isSpace = p.includes('space') || p.includes('cosmos') || p.includes('star') || p.includes('planet') || p.includes('orbit') || p.includes('astronaut');
    let isNature = p.includes('nature') || p.includes('ocean') || p.includes('animal') || p.includes('waterfall') || p.includes('wild') || p.includes('mountain');

    let treatments: ArgonTreatment[] = [];
    let smartChips: string[] = [
      '+ 35mm Anamorphic Lens',
      '+ Golden Hour Rim Light',
      '+ Volumetric Fog & Rain',
      '+ Steadicam Push-In',
      '+ Shallow Depth (f/1.4)',
      '+ Kodak Vision3 500T Grain',
      '+ Specular Lens Flare',
      '+ 8k Documentary Realism'
    ];

    if (isCyber) {
      treatments = [
        {
          id: 'arg_cyber_cinematic',
          styleName: '35mm Neon Anamorphic Cinema',
          badge: 'ARGON // 35MM PRO',
          icon: 'movie_filter',
          description: 'Ultra-photorealistic Panavision anamorphic look drenched in neon reflections and rain haze.',
          prompt: `35mm Panavision anamorphic wide shot: ${concept}. Drenched in luminous cyan and neon magenta reflections across rain-slicked asphalt, authentic fluid dynamics and water splashes, volumetric steam rising from street grates, shallow depth of field (f/1.8), organic Kodak film grain, high dynamic range.`,
          cameraMotion: 'zoom_in',
          opticalLens: '35mm Anamorphic',
          aspectRatio: '16:9',
          lighting: 'High-contrast neon key with volumetric cyan backlighting',
          colorGrade: 'Teal & Neon Magenta 35mm Film Grade'
        },
        {
          id: 'arg_cyber_fpv',
          styleName: 'High-Velocity FPV Pursuit',
          badge: 'ARGON // KINETIC FPV',
          icon: 'sports_motorsports',
          description: 'Fast-paced kinetic camera rush through holographic skyscraper spires.',
          prompt: `High-speed FPV drone dive through towering neon skyscrapers: ${concept}. Razor-sharp motion blur streaks, dynamic roll axis banking around holographic billboards, volumetric rain droplets whipping across wide angle lens, high contrast color saturation, cinematic 60fps pacing.`,
          cameraMotion: 'drone_orbit',
          opticalLens: '24mm Wide',
          aspectRatio: '16:9',
          lighting: 'Strobe neon rim illumination with intense motion streaks',
          colorGrade: 'High Contrast Cyberpunk Punch'
        },
        {
          id: 'arg_cyber_noir',
          styleName: 'Neo-Noir Chiaroscuro Mystery',
          badge: 'ARGON // NOIR SUSPENSE',
          icon: 'visibility',
          description: 'Moody low-key silhouette lighting with atmospheric fog and emotional depth.',
          prompt: `Low-key chiaroscuro 85mm portrait: ${concept}. Moody silhouette rim-lit by a single flickering neon sign through dense rolling fog, slow emotional push-in, shallow depth of field with creamy bokeh, subtle halation glow around highlights, deep midnight blacks.`,
          cameraMotion: 'pan_right',
          opticalLens: '85mm Portrait',
          aspectRatio: '16:9',
          lighting: 'Low-key chiaroscuro with cold cyan rim and deep shadows',
          colorGrade: 'Neo-Noir Kodak Double-X'
        }
      ];
      smartChips = [
        '+ Neon Rain Reflections',
        '+ 35mm Anamorphic Streaks',
        '+ Volumetric Fog & Mist',
        '+ FPV Drone Rush',
        '+ Shallow Depth f/1.8',
        '+ Holographic Glow',
        '+ Wet Asphalt Puddles',
        '+ Kodak 500T Grain'
      ];
    } else if (isSamurai) {
      treatments = [
        {
          id: 'arg_samurai_kurosawa',
          styleName: 'Epic Kurosawa Cinema (Crimson Mist)',
          badge: 'ARGON // HISTORICAL EPIC',
          icon: 'swords',
          description: 'Masterful atmospheric period drama with blowing autumn leaves and mist.',
          prompt: `35mm Panavision anamorphic master shot: ${concept}. Swirling crimson maple leaves carried by wind gusts, dense mountain temple mist, authentic fabric texture on woven armor, specular steel reflection on katana blade, natural golden dusk side-lighting, organic film grain.`,
          cameraMotion: 'zoom_in',
          opticalLens: '35mm Anamorphic',
          aspectRatio: '16:9',
          lighting: 'Soft diffused misty twilight with subtle golden sunbeams',
          colorGrade: 'Fuji ETERNA Crimson & Charcoal'
        },
        {
          id: 'arg_samurai_combat',
          styleName: 'Kinetic Katana Duel Focus',
          badge: 'ARGON // KINETIC ACTION',
          icon: 'flash_on',
          description: 'Intense low-angle tracking shot capturing sudden martial velocity.',
          prompt: `Low-angle tracking shot: ${concept}. Razor-sharp focus on hand drawing katana from scabbard, water droplets frozen mid-air off blade, rapid camera pan catching defensive stance, high micro-contrast, authentic martial momentum, 35mm shallow focus.`,
          cameraMotion: 'pan_left',
          opticalLens: '50mm Prime',
          aspectRatio: '16:9',
          lighting: 'Dramatic directional rim light highlighting mist and rain',
          colorGrade: 'Bleach Bypass Desaturated Action'
        },
        {
          id: 'arg_samurai_zen',
          styleName: 'Contemplative 85mm Solitude',
          badge: 'ARGON // ATMOSPHERIC NOIR',
          icon: 'filter_vintage',
          description: 'Poetic close-up with extreme shallow depth and gentle rain physics.',
          prompt: `85mm telephoto close-up: ${concept}. Raindrops sliding down bamboo hat brim, eyes focused forward with quiet resolve, blurred misty bamboo forest background with soft circular bokeh, subtle vintage lens vignette, warm amber highlights.`,
          cameraMotion: 'static',
          opticalLens: '85mm Portrait',
          aspectRatio: '16:9',
          lighting: 'Natural overcast skylight with soft wrap-around fill',
          colorGrade: 'Classic 1970s Technicolor Film Stock'
        }
      ];
      smartChips = [
        '+ Swirling Autumn Leaves',
        '+ Katana Blade Reflection',
        '+ Dense Mountain Mist',
        '+ 85mm Telephoto Bokeh',
        '+ Low-Angle Tracking',
        '+ Kurosawa Wind & Rain',
        '+ Fuji Eterna 8543 Grade',
        '+ Woven Armor Texture'
      ];
    } else if (isCar) {
      treatments = [
        {
          id: 'arg_car_drift',
          styleName: 'Asphalt Drift & Tire Smoke',
          badge: 'ARGON // ACTION APEX',
          icon: 'speed',
          description: 'Ground-level chase camera with realistic suspension roll and smoke physics.',
          prompt: `Ground-level 24mm ultra-wide chase cam: ${concept}. Twin-turbo exhaust spitting blue flames, dense white tire smoke billowing under red LED taillights, realistic chassis roll and suspension compression over asphalt bumps, wet pavement reflections, 24fps motion blur.`,
          cameraMotion: 'zoom_in',
          opticalLens: '24mm Wide',
          aspectRatio: '16:9',
          lighting: 'Low-angle taillight glow with volumetric tire smoke illumination',
          colorGrade: 'Blockbuster Teal & Orange'
        },
        {
          id: 'arg_car_orbit',
          styleName: '360° Technocrane Grid Orbit',
          badge: 'ARGON // SHOWCASE SWEEP',
          icon: 'rotate_right',
          description: 'Smooth continuous camera orbit emphasizing aerodynamic curves and carbon fiber.',
          prompt: `Smooth technocrane 360-degree orbit: ${concept}. Glossy clearcoat reflections tracing aerodynamic bodylines, illuminated brake calipers glowing behind forged wheels, dusk city skyline bokeh rotating in background, pristine commercial automotive grade.`,
          cameraMotion: 'drone_orbit',
          opticalLens: '50mm Prime',
          aspectRatio: '16:9',
          lighting: 'Studio horizon light bar reflections with soft golden ambient',
          colorGrade: 'Commercial Automotive Arri Log-C'
        },
        {
          id: 'arg_car_cockpit',
          styleName: 'Intense 85mm Cockpit Steadicam',
          badge: 'ARGON // FIRST PERSON',
          icon: 'sports_score',
          description: 'High-speed interior perspective with telemetry and night highway lights.',
          prompt: `Cockpit interior 85mm angle: ${concept}. Driver hands shifting sequential transmission, digital telemetry gauges glowing, expressway streetlights streaking rhythmically across windshield glass, heavy rumble vibration, visceral driver focus.`,
          cameraMotion: 'static',
          opticalLens: '85mm Portrait',
          aspectRatio: '16:9',
          lighting: 'Passing sodium streetlamps and digital instrument cluster glow',
          colorGrade: 'Midnight Tokyo Expressway Grade'
        }
      ];
      smartChips = [
        '+ Billowing Tire Smoke',
        '+ Twin-Turbo Blue Exhaust Flames',
        '+ Ground-Level Chase Cam',
        '+ Chassis Body Roll Physics',
        '+ Wet Pavement Streaks',
        '+ 360° Technocrane Orbit',
        '+ Arri Alexa Log-C Look',
        '+ 24mm Ultra-Wide Perspective'
      ];
    } else if (isSpace) {
      treatments = [
        {
          id: 'arg_space_interstellar',
          styleName: 'Interstellar IMAX Cosmos',
          badge: 'ARGON // IMAX 70MM',
          icon: 'rocket',
          description: 'Majestic cosmic scale with planetary curvature and realistic zero-G physics.',
          prompt: `IMAX 70mm deep space panoramic shot: ${concept}. Massive ringed gas giant planet looming in background, crystalline ice rings glittering in stark directional sunlight, realistic zero-gravity tether movement, pitch black cosmic void with razor-sharp stars, documentary realism.`,
          cameraMotion: 'drone_orbit',
          opticalLens: '24mm Wide',
          aspectRatio: '16:9',
          lighting: 'Unfiltered directional harsh sunlight with deep spatial shadow',
          colorGrade: 'IMAX 70mm Deep Space Clarity'
        },
        {
          id: 'arg_space_helmet',
          styleName: 'Visor Reflection & EVA Pulse',
          badge: 'ARGON // ASTRONAUT EVA',
          icon: 'lens',
          description: 'Intimate helmet visor reflection with glowing internal telemetry HUD.',
          prompt: `85mm hero macro shot: ${concept}. Gold-tinted astronaut helmet visor reflecting shimmering nebula clouds and glowing ship hull, digital heads-up display telemetry flickering softly, slow micro-floating camera movement, pristine specular glare.`,
          cameraMotion: 'zoom_in',
          opticalLens: '85mm Portrait',
          aspectRatio: '16:9',
          lighting: 'Cosmic nebula emission glow and warm helmet internal LED',
          colorGrade: 'Cosmic Cyan & Deep Amber'
        },
        {
          id: 'arg_space_thruster',
          styleName: 'RCS Thruster Burst Sequence',
          badge: 'ARGON // KINETIC SCI-FI',
          icon: 'auto_awesome',
          description: 'Engineering exterior perspective showing cold-gas thruster firings.',
          prompt: `Steadicam 50mm exterior hull angle: ${concept}. Cold-gas RCS thruster bursts illuminating titanium panels with bright white particle plumes, slow orbital deceleration drift, detailed micro-meteorite scarring on plating, true physical vacuum realism.`,
          cameraMotion: 'pan_right',
          opticalLens: '50mm Prime',
          aspectRatio: '16:9',
          lighting: 'High-contrast solar rim with cold metallic fill',
          colorGrade: 'Hard Sci-Fi Neutral Titanium'
        }
      ];
      smartChips = [
        '+ Ringed Planet Background',
        '+ Visor Nebula Reflection',
        '+ RCS Thruster Plumes',
        '+ Zero-G Physics Float',
        '+ Pitch Black Cosmic Void',
        '+ 24mm IMAX Panoramic',
        '+ Titanium Hull Texture',
        '+ Golden Sun Glare'
      ];
    } else {
      // General Hollywood Cinematography
      treatments = [
        {
          id: 'arg_hollywood_35mm',
          styleName: 'Hollywood 35mm Master Take',
          badge: 'ARGON // MASTER 35MM',
          icon: 'movie_filter',
          description: 'Golden hour Panavision anamorphic shot with authentic organic film grain and mist.',
          prompt: `35mm Panavision anamorphic wide shot at golden hour: ${concept}. Masterful volumetric atmosphere with subtle mist, natural specular rim highlights, soft depth of field (f/2.0), realistic physical motion blur, analog cinema grain, 8k documentary clarity.`,
          cameraMotion: 'zoom_in',
          opticalLens: '35mm Anamorphic',
          aspectRatio: '16:9',
          lighting: 'Warm golden hour rim lighting with soft diffused fill',
          colorGrade: 'Kodak Vision3 5219 Warm Film Grade'
        },
        {
          id: 'arg_hollywood_action',
          styleName: 'Dynamic Steadicam Tracking',
          badge: 'ARGON // KINETIC TRACK',
          icon: 'videocam',
          description: 'Low-angle energetic tracking camera following subject movement with urgency.',
          prompt: `Low-angle steadicam tracking shot: ${concept}. Dynamic fluid camera motion moving alongside the action, crisp atmospheric particles catching side-light, balanced micro-contrast, organic movement weight, high-energy cinematic pacing.`,
          cameraMotion: 'pan_right',
          opticalLens: '50mm Prime',
          aspectRatio: '16:9',
          lighting: 'High-contrast directional side lighting with atmospheric dust',
          colorGrade: 'Modern Blockbuster High-Contrast Look'
        },
        {
          id: 'arg_hollywood_macro',
          styleName: 'Atmospheric 85mm Close-Up',
          badge: 'ARGON // HERO CLOSE-UP',
          icon: 'camera',
          description: 'Intimate focal focus with creamy background bokeh and emotional depth.',
          prompt: `85mm telephoto portrait shot: ${concept}. Shallow depth of field isolating subject against softly blurred background lights, creamy circular bokeh, volumetric side-lighting, subtle analog halation bloom, rich emotional texture.`,
          cameraMotion: 'zoom_out',
          opticalLens: '85mm Portrait',
          aspectRatio: '16:9',
          lighting: 'Soft wrap-around key with delicate rim separation',
          colorGrade: 'Fuji ETERNA Muted Portrait Science'
        }
      ];
      smartChips = [
        '+ 35mm Panavision Lens',
        '+ Golden Hour Rim Light',
        '+ Steadicam Tracking Shot',
        '+ Volumetric Fog & Mist',
        '+ Shallow Depth (f/1.8)',
        '+ Creamy 85mm Bokeh',
        '+ Kodak 500T Analog Grain',
        '+ 8k Documentary Realism'
      ];
    }

    return {
      concept,
      treatments,
      smartModifierChips: smartChips,
      isGeminiPowered: false
    };
  }

  public async generateMovieScript(concept: string, genre = 'sci-fi'): Promise<GeneratedMovieScript> {
    const trimmed = (concept || '').trim() || 'A journey through unknown territory';

    if (this.config.openrouterApiKey) {
      try {
        const sys = `You are a visionary Hollywood screenwriter, showrunner, and director specializing in cinematic narratives, high-stakes action, sci-fi, drama, and thrillers.
Create a structured 4-scene screenplay based on the user's premise.
Each scene must represent a high-production cinematic slot with multi-angle coverage, authentic character motion, lighting, and soundscape.
Output strict JSON with this exact schema:
{
  "title": "Compelling Short Film Title",
  "logline": "One or two sentence dramatic logline capturing the premise, stakes, and narrative arc",
  "genre": "sci-fi" | "action" | "documentary" | "drama" | "fantasy" | "thriller" | "cyberpunk" | "samurai",
  "soundtrack": "cyberpunk_synth" | "cosmic_ambience" | "epic_orchestral" | "dark_ambient",
  "scenes": [
    {
      "title": "Act I — Scene Title",
      "prompt": "Detailed cinematic visual prompt specifying camera lenses (e.g. 35mm anamorphic, f/1.8), lighting, dynamic physical motion, and environment for video diffusion",
      "cameraMotion": "orbit" | "fpv_rush" | "zoom_in" | "pan_left" | "pan_right" | "tilt_up" | "static",
      "duration": 5.0,
      "transition": "fade" | "fadeblack" | "wipeleft" | "wiperight" | "radial" | "cut",
      "subtitle": "Character dialogue with speaker name or voiceover narration",
      "modelId": "cinematic-photorealism-engine"
    }
  ]
}`;
        const content = await this.callOpenRouter([
          { role: 'system', content: sys },
          { role: 'user', content: `Create a structured 4-scene screenplay for the concept: "${trimmed}" in genre: "${genre}".` }
        ], this.config.temperature, this.config.openrouterModel || 'deepseek/deepseek-r1:free');

        let text = content.trim();
        if (text.startsWith('```')) {
          text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        }
        const firstBrace = text.indexOf('{');
        const lastBrace = text.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          text = text.substring(firstBrace, lastBrace + 1);
        }
        const parsed = JSON.parse(text);
        if (parsed.scenes && Array.isArray(parsed.scenes) && parsed.scenes.length >= 2) {
          return {
            title: parsed.title || trimmed,
            logline: parsed.logline || 'A high-production cinematic sequence.',
            genre: parsed.genre || genre,
            soundtrack: parsed.soundtrack || 'epic_orchestral',
            scenes: parsed.scenes,
            isGeminiPowered: true
          };
        }
      } catch (err) {
        console.warn('[GeminiService] OpenRouter movie script generation failed, falling back to Gemini or procedural:', err);
      }
    }

    if (this.aiClient && this.config.apiKey) {
      try {
        const systemInstruction = `You are a visionary Hollywood screenwriter, showrunner, and director specializing in cinematic narratives, high-stakes action, sci-fi, drama, and thrillers.
Create a structured 4-scene screenplay based on the user's premise.
Each scene must represent a high-production cinematic slot of at least 32.0 seconds with multi-angle coverage, authentic character motion, lighting, and soundscape.
Output strict JSON with this exact schema:
{
  "title": "Compelling Short Film Title",
  "logline": "One or two sentence dramatic logline capturing the premise, stakes, and narrative arc",
  "genre": "sci-fi" | "action" | "documentary" | "drama" | "fantasy" | "thriller" | "cyberpunk" | "samurai",
  "soundtrack": "cyberpunk_synth" | "cosmic_ambience" | "epic_orchestral" | "dark_ambient",
  "scenes": [
    {
      "title": "Act I — Scene Title",
      "prompt": "Detailed cinematic visual prompt specifying camera lenses (e.g. 35mm anamorphic, f/1.8), lighting (volumetric mist, rim light, golden hour, neon reflection), dynamic physical motion, and environment for video diffusion",
      "cameraMotion": "orbit" | "fpv_rush" | "zoom_in" | "pan_left" | "pan_right" | "tilt_up" | "static",
      "duration": 32.0,
      "transition": "fade" | "fadeblack" | "wipeleft" | "wiperight" | "radial" | "cut",
      "subtitle": "Character dialogue with speaker name (e.g. 'Kaelen: \"Hold the perimeter!\"') or poetic voiceover narration [SFX: Sound cue]",
      "modelId": "google-veo-2" | "wan-2.1-14b" | "hunyuan-video" | "kling-v1.6-pro" | "ltx-video-2b-v0.9.5"
    }
  ]
}
Ensure exactly 4 scenes are generated with high visual contrast, compelling arc, and 32.0s duration per scene slot.`;

        const response = await this.executeWithTimeout(
          this.aiClient.models.generateContent({
            model: this.config.defaultModel || 'gemini-2.0-flash',
            contents: `Create a structured 4-scene screenplay (each act >= 32.0s) for the concept: "${trimmed}" in genre: "${genre}". Include character dialogues, camera motion, and vivid 35mm visual prompts.`,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              temperature: 0.8
            }
          }),
          30000,
          'Gemini generateMovieScript'
        );

        let text = response.text?.trim() || '';
        if (text.startsWith('```')) {
          text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        }
        const firstBrace = text.indexOf('{');
        const lastBrace = text.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          text = text.substring(firstBrace, lastBrace + 1);
        }
        const parsed = JSON.parse(text);
        const scenes = (parsed.scenes || []).map((sc: any, idx: number) => ({
          title: sc.title || `Act ${idx + 1}`,
          prompt: sc.prompt || trimmed,
          cameraMotion: sc.cameraMotion || 'orbit',
          duration: Math.max(32.0, Number(sc.duration) || 32.0),
          transition: sc.transition || (idx === 3 ? 'fadeblack' : 'fade'),
          subtitle: sc.subtitle || '',
          modelId: sc.modelId || 'google-veo-2'
        }));

        if (scenes.length >= 2) {
          return {
            title: parsed.title || 'Cinematic Vision',
            logline: parsed.logline || trimmed,
            genre: parsed.genre || genre,
            soundtrack: parsed.soundtrack || 'epic_orchestral',
            scenes: scenes,
            isGeminiPowered: true
          };
        }
      } catch (err) {
        console.warn('[GeminiService] Gemini script generation failed or timed out, activating Neural Screenwriter Engine:', err);
      }
    }

    // Advanced Neural Screenwriter Engine (offline / procedural fallback)
    return this.generateProceduralMovieScript(trimmed, genre);
  }

  private generateProceduralMovieScript(concept: string, rawGenre: string): GeneratedMovieScript {
    const pLower = (concept + ' ' + rawGenre).toLowerCase();
    const rand = (seed: number) => {
      const x = Math.sin(seed++) * 10000;
      return x - Math.floor(x);
    };
    const salt = Date.now() % 100000;

    let subgenre = 'cyberpunk';
    let soundtrack: GeneratedMovieScript['soundtrack'] = 'cyberpunk_synth';

    if (pLower.includes('samurai') || pLower.includes('katana') || pLower.includes('ronin') || pLower.includes('blade') || pLower.includes('shogun') || pLower.includes('sword') || pLower.includes('duel')) {
      subgenre = 'samurai';
      soundtrack = 'epic_orchestral';
    } else if (pLower.includes('chase') || pLower.includes('drift') || pLower.includes('pursuit') || pLower.includes('racing') || pLower.includes('expressway') || pLower.includes('car')) {
      subgenre = 'chase';
      soundtrack = 'cyberpunk_synth';
    } else if (pLower.includes('heist') || pLower.includes('infiltrat') || pLower.includes('breach') || pLower.includes('vault') || pLower.includes('tactical') || pLower.includes('bunker')) {
      subgenre = 'heist';
      soundtrack = 'dark_ambient';
    } else if (pLower.includes('space') || pLower.includes('orbital') || pLower.includes('star') || pLower.includes('singularity') || pLower.includes('galaxy') || pLower.includes('planet')) {
      subgenre = 'space';
      soundtrack = 'cosmic_ambience';
    } else if (pLower.includes('noir') || pLower.includes('detective') || pLower.includes('shadow') || pLower.includes('crime') || pLower.includes('rain')) {
      subgenre = 'noir';
      soundtrack = 'dark_ambient';
    } else if (pLower.includes('fantasy') || pLower.includes('dragon') || pLower.includes('sorcery') || pLower.includes('magic') || pLower.includes('relic')) {
      subgenre = 'fantasy';
      soundtrack = 'epic_orchestral';
    }

    const titlePrefixes = {
      cyberpunk: ['NEON REQUIEM', 'CHRONO PROTOCOL', 'CYBERNETIC HORIZON', 'SYNTHETIC APEX', 'GHOST VECTOR'],
      samurai: ['SHŌGUN', 'BLADE OF THE CRIMSON ECLIPSE', 'RONIN’S SILENCE', 'TEMPLE OF IRON', 'FALLEN STEEL'],
      chase: ['REDLINE OVERDRIVE', 'MIDNIGHT PURSUIT', 'VELOCITY ZERO', 'APEX DRIFT', 'TURBO PHANTOM'],
      heist: ['THE VAULT PROTOCOL', 'BLACK ICE INFILTRATION', 'PROJECT ZERO', 'CIPHER BREACH', 'SILENT HEIST'],
      space: ['CELESTIAL ANOMALY', 'ORBITAL SINGULARITY', 'VOYAGE TO THE TITAN GATE', 'HORIZON ECLIPSE', 'ECHOES OF THE NEBULA'],
      noir: ['SHADOWS OF VERIDIA', 'THE RAIN-SLICK ALLEY', 'SMOKE AND CYLINDERS', 'MIDNIGHT WITNESS', 'OBSIDIAN REVOLVER'],
      fantasy: ['THE ASHEN RUNESTONE', 'DAWN OF THE CELESTIAL DRAGON', 'SANCTUM OF EMBER', 'MYTH OF AVALON', 'CHRONICLES OF RUNES']
    };

    const chosenPrefix = titlePrefixes[subgenre as keyof typeof titlePrefixes] || titlePrefixes.cyberpunk;
    const titleIndex = Math.floor(rand(salt) * chosenPrefix.length);
    const scriptTitle = `${chosenPrefix[titleIndex]}: ${concept.split(' ').slice(0, 3).map(w => w.toUpperCase()).join(' ') || 'THE ODYSSEY'}`;

    if (subgenre === 'samurai') {
      return {
        title: scriptTitle,
        logline: `In an era of warring clans, a wandering ronin must defend ${concept} from shadow assassins beneath the falling crimson leaves.`,
        genre: 'Samurai Action Combat',
        soundtrack: 'epic_orchestral',
        scenes: [
          {
            title: 'Act I: The Misty Grove',
            prompt: `Cinematic 35mm anamorphic wide shot: A lone ronin stands amidst towering bamboo forest in morning mist, hand resting on katana hilt. ${concept}. Golden sunlight piercing fog canopy, falling bamboo leaves, 8k documentary clarity.`,
            cameraMotion: 'orbit',
            duration: 32.0,
            transition: 'fade',
            subtitle: 'Jin (VO): "The wind does not apologize to the bamboo. It only cuts." [SFX: Wind howling through bamboo, distant thunder]',
            modelId: 'google-veo-2'
          },
          {
            title: 'Act II: The Temple Standoff',
            prompt: `Fast-moving dynamic low-angle tracking shot: Four black-robed shadow clan assassins draw curved blades in unison across rain-soaked temple courtyard. Raindrops splashing on stone flags, lightning flash illumination, fluid physics.`,
            cameraMotion: 'fpv_rush',
            duration: 32.0,
            transition: 'wipeleft',
            subtitle: 'Shadow Leader: "You cannot outrun your past, ronin." [SFX: Steel blades sliding from wooden scabbards, thunderclap]',
            modelId: 'wan-2.1-14b'
          },
          {
            title: 'Act III: The Crimson Duel',
            prompt: `Slow dramatic push-in shot: Ronin deflects a flurry of spark-throwing sword strikes in mid-air above roaring temple waterfall. Anamorphic lens flare, swirling red maple leaves, slow-motion water droplets (120fps).`,
            cameraMotion: 'zoom_in',
            duration: 32.0,
            transition: 'radial',
            subtitle: 'Jin: "My past is carved in steel. And steel remembers." [SFX: Katana clash resonance, roaring waterfall, taiko drum swell]',
            modelId: 'kling-v1.6-pro'
          },
          {
            title: 'Act IV: The Silent Dawn',
            prompt: `Grand ascending camera tilt: The ronin sheathes his katana with a subtle metallic click as golden dawn breaks over mountain sanctuary, mist rising from valley below.`,
            cameraMotion: 'tilt_up',
            duration: 32.0,
            transition: 'fadeblack',
            subtitle: 'Jin (VO): "Peace is not the absence of blade. It is knowing when to let it rest." [SFX: Katana lock in scabbard, morning bird song, flute]',
            modelId: 'ltx-video-2b-v0.9.5'
          }
        ],
        isGeminiPowered: false
      };
    }

    if (subgenre === 'chase') {
      return {
        title: scriptTitle,
        logline: `A relentless high-speed midnight chase across neon expressway bridges as pilots fight to secure ${concept}.`,
        genre: 'High-Octane Pursuit',
        soundtrack: 'cyberpunk_synth',
        scenes: [
          {
            title: 'Act I: Green Light Ignition',
            prompt: `Cinematic ultra-wide tracking shot: Two modified twin-turbo sports cars idling at rain-slicked city intersection at 2 AM. Exhaust flames popping, neon billboards reflecting in wet asphalt, steam rising from grates, 35mm film grain.`,
            cameraMotion: 'pan_right',
            duration: 32.0,
            transition: 'fade',
            subtitle: 'Marcus (Radio): "Green light in three... don\'t blink." [SFX: Heavy V8 idle rumble, turbo flutter, rain patter]',
            modelId: 'google-veo-2'
          },
          {
            title: 'Act II: The Expressway Slalom',
            prompt: `Blistering FPV chase camera rushing inches above pavement: Vehicles weaving at 160 MPH through highway traffic, tire smoke drifting across camera lens, headlights carving through volumetric tunnel haze.`,
            cameraMotion: 'fpv_rush',
            duration: 32.0,
            transition: 'wipeleft',
            subtitle: 'Elena (Radio): "Barricade ahead at Sector 4! Take the bridge ramp!" [SFX: Screeching tires, twin-turbo spool, Doppler horn pass]',
            modelId: 'wan-2.1-14b'
          },
          {
            title: 'Act III: The Suspension Bridge Leap',
            prompt: `Slow dramatic 360-degree orbit shot: Lead vehicle executing high-angle drift across suspension bridge toll barrier, sparks flying from chassis, blue nitrous exhaust flare illuminating mist.`,
            cameraMotion: 'orbit',
            duration: 32.0,
            transition: 'radial',
            subtitle: 'Marcus: "Nitrous engaged. See you on the other side." [SFX: Nitrous hiss, suspension creak, massive bass drop]',
            modelId: 'kling-v1.6-pro'
          },
          {
            title: 'Act IV: Beyond The City Line',
            prompt: `Ascending crane shot rising above coastal cliffs at sunrise: Twin cars cruising into golden dawn highway, ocean waves crashing below, cinematic wide Panavision framing.`,
            cameraMotion: 'tilt_up',
            duration: 32.0,
            transition: 'fadeblack',
            subtitle: 'Elena (VO): "They build roads to contain us. We only look for the horizon." [SFX: Engine decelerating, ocean surf, synth outro]',
            modelId: 'ltx-video-2b-v0.9.5'
          }
        ],
        isGeminiPowered: false
      };
    }

    if (subgenre === 'heist') {
      return {
        title: scriptTitle,
        logline: `A covert tactical infiltration unit executes a zero-footprint breach to extract ${concept} before lockdown.`,
        genre: 'Tactical Covert Action',
        soundtrack: 'dark_ambient',
        scenes: [
          {
            title: 'Act I: Rooftop Insertion',
            prompt: `Cinematic high-angle drone shot: Two tactical operatives in matte-black suits rappelling down glass facade of towering skyscraper in stormy night. Lightning flash, rain streaming down glass, 35mm film grain.`,
            cameraMotion: 'tilt_up',
            duration: 32.0,
            transition: 'fade',
            subtitle: 'Vance (Comms): "Insertion confirmed. Grid sensors going offline in ten seconds." [SFX: Wind gust, cable winch whirr, thunder]',
            modelId: 'google-veo-2'
          },
          {
            title: 'Act II: The Laser Corridor',
            prompt: `Low-angle tracking camera gliding forward through subterranean high-security corridor: Interlocking red laser security grids sweep across polished marble floor as operative executes silent dive roll.`,
            cameraMotion: 'fpv_rush',
            duration: 32.0,
            transition: 'wipeleft',
            subtitle: 'Cipher: "Laser cycle synced. Step on my mark... now!" [SFX: High-pitch laser hum, suppressed boot steps, electronic chirps]',
            modelId: 'wan-2.1-14b'
          },
          {
            title: 'Act III: The Core Extraction',
            prompt: `Slow push-in shot inside subterranean vault: Massive circular vault door rotating open with heavy mechanical gears, revealing glowing cryptographic canister containing ${concept}. Volumetric cold nitrogen vapor.`,
            cameraMotion: 'zoom_in',
            duration: 32.0,
            transition: 'radial',
            subtitle: 'Vance: "Package acquired. Security alarm triggered—we have ninety seconds!" [SFX: Massive hydraulic vault hiss, klaxon alarm, heart-beat sub pulse]',
            modelId: 'kling-v1.6-pro'
          },
          {
            title: 'Act IV: The Skyhook Evac',
            prompt: `Sweeping orbital camera pull: Operatives leaping from rooftop helipad into waiting extraction quadcopter as searchlights converge below, soaring over neon metropolis.`,
            cameraMotion: 'orbit',
            duration: 32.0,
            transition: 'fadeblack',
            subtitle: 'Vance (VO): "Clean extraction. Shadows leave no traces." [SFX: Heavy rotor blades thumping, police sirens fading below, dark bass drone]',
            modelId: 'ltx-video-2b-v0.9.5'
          }
        ],
        isGeminiPowered: false
      };
    }

    if (subgenre === 'space') {
      return {
        title: scriptTitle,
        logline: `An exploratory deep-space mission navigates uncharted orbital anomalies to investigate ${concept}.`,
        genre: 'Cosmic Space Odyssey',
        soundtrack: 'cosmic_ambience',
        scenes: [
          {
            title: 'Act I: Silent Orbit',
            prompt: `Cinematic wide 2.39:1 Panavision shot: Exploration vessel \'Endeavour\' drifting past rings of ice planet. Blue stellar glare piercing crystalline particles, earth-like planet below, photorealistic physics.`,
            cameraMotion: 'orbit',
            duration: 32.0,
            transition: 'fade',
            subtitle: 'Dr. Aris (Log): "Stardate 4092. We have reached the boundary of known signals." [SFX: Ambient spacecraft pressurization hum, radio static, cosmic tone]',
            modelId: 'google-veo-2'
          },
          {
            title: 'Act II: Entering The Anomaly',
            prompt: `FPV forward rush shot: Shuttle descending through glowing purple plasma ionization field around gravitational rift. Shaking cockpit interior, warning consoles flashing amber, external hull sparks.`,
            cameraMotion: 'fpv_rush',
            duration: 32.0,
            transition: 'wipeleft',
            subtitle: 'Pilot Thorne: "Gravity shears increasing by thirty percent! Hull holding!" [SFX: Hull groaning under stress, sensor beeping, plasma roar]',
            modelId: 'wan-2.1-14b'
          },
          {
            title: 'Act III: The Monolith Discovery',
            prompt: `Slow dramatic push-in shot: Massive ancient geometric Dyson structure floating inside nebula core, ancient fractal circuits illuminating in sapphire blue as vessel headlights illuminate surface.`,
            cameraMotion: 'zoom_in',
            duration: 32.0,
            transition: 'radial',
            subtitle: 'Dr. Aris: "It isn\'t wreckage. It\'s an invitation." [SFX: Resonant crystalline harmonic frequency, deep sub-bass resonance]',
            modelId: 'kling-v1.6-pro'
          },
          {
            title: 'Act IV: Transcending The Event Horizon',
            prompt: `Ascending celestial camera tilt: Starship accelerates into the luminous core of the gate as space curves into infinite polychromatic light rays, soaring beyond the known cosmos.`,
            cameraMotion: 'tilt_up',
            duration: 32.0,
            transition: 'fadeblack',
            subtitle: 'Dr. Aris (VO): "We did not discover the universe. The universe woke us up." [SFX: Warp drive surge, ethereal choral swell, silent crescendo]',
            modelId: 'ltx-video-2b-v0.9.5'
          }
        ],
        isGeminiPowered: false
      };
    }

    // Default Cyberpunk / Sci-Fi Narrative
    return {
      title: scriptTitle,
      logline: `In the rain-drenched canyons of Neo-Veridia, an operative uncovers a hidden truth regarding ${concept}.`,
      genre: 'Cyberpunk Sci-Fi Action',
      soundtrack: 'cyberpunk_synth',
      scenes: [
        {
          title: 'Act I: The Rain-Slick Spire',
          prompt: `Cinematic wide establishing tracking shot: Rain-slicked rooftops of neon metropolis at dusk. Atmospheric mist, holographic advertisements glowing cyan and magenta, flying aerocars gliding past, 35mm film grain, 8k resolution. ${concept}.`,
          cameraMotion: 'orbit',
          duration: 32.0,
          transition: 'fade',
          subtitle: 'Kaelen (VO): "In the city of forgotten code, only the watchers remember the sky." [SFX: Heavy rain patter, hover turbine whine, synth drone]',
          modelId: 'google-veo-2'
        },
        {
          title: 'Act II: The Subterranean Breach',
          prompt: `Fast-moving dynamic low-angle tracking shot: Cybernetic operative dashing through underground data conduit, glowing fiber optic cables sparking, plasma weapon ready, water splashing under boots.`,
          cameraMotion: 'fpv_rush',
          duration: 32.0,
          transition: 'wipeleft',
          subtitle: 'Kaelen: "Firewall bypassed. Initiate tactical extraction." [SFX: Suppressed energy blast, glass shatter, electric hiss]',
          modelId: 'wan-2.1-14b'
        },
        {
          title: 'Act III: The Mainframe Core',
          prompt: `Slow dramatic push-in shot revealing intricate living quantum server core, golden hour anamorphic flare, cryogenic vapor rolling off server racks, holographic data stream dancing in mid-air.`,
          cameraMotion: 'zoom_in',
          duration: 32.0,
          transition: 'radial',
          subtitle: 'AI Sentinel: "You are not authorized for the dawn." [SFX: Quantum server hum, robotic voice modulation, sub-bass pulse]',
          modelId: 'kling-v1.6-pro'
        },
        {
          title: 'Act IV: Wings of Light',
          prompt: `Grand ascending camera tilt revealing vast panoramic horizon: Operative soaring on hover-bike out of megastructure into celestial dawn, morning sunlight breaking through storm clouds over endless futuristic city.`,
          cameraMotion: 'tilt_up',
          duration: 32.0,
          transition: 'fadeblack',
          subtitle: 'Kaelen (VO): "Liberation is not given. It is taken on wings of light." [SFX: Turbine roar accelerating, triumphant synth arpeggio, morning breeze]',
          modelId: 'ltx-video-2b-v0.9.5'
        }
      ],
      isGeminiPowered: false
    };
  }

  public async analyzeVideoOrImage(filePath: string): Promise<{
    description: string;
    suggestedPrompt: string;
    cameraMotion: string;
    colorPalette: string[];
    recommendedLut: string;
    lightingAnalysis: string;
    cinematicVoiceover: string;
    isGeminiPowered?: boolean;
  }> {
    if (!fs.existsSync(filePath)) {
      console.warn(`[GeminiService] Media file not found at ${filePath}, using intelligent procedural scene director analysis`);
      return this.generateProceduralSceneAnalysis(filePath);
    }

    let imageToAnalyze = filePath;
    let tempFrameCreated: string | null = null;
    const ext = path.extname(filePath).toLowerCase();

    // If it's a video file, extract a clean 1080p frame at 1s using ffmpeg for instantaneous analysis
    if (ext === '.mp4' || ext === '.mov' || ext === '.webm') {
      try {
        const tempDir = path.join(this.storageDir, 'temp');
        if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
        const framePath = path.join(tempDir, `frame_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.jpg`);
        const ffmpegBin = fs.existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg';
        await execFileAsync(ffmpegBin, ['-ss', '00:00:01', '-i', filePath, '-frames:v', '1', '-q:v', '2', framePath, '-y']);
        if (fs.existsSync(framePath) && fs.statSync(framePath).size > 1000) {
          imageToAnalyze = framePath;
          tempFrameCreated = framePath;
        }
      } catch (err) {
        console.warn('[GeminiService] Frame extraction failed, proceeding with direct file:', err);
      }
    }

    if (this.aiClient && this.config.apiKey) {
      try {
        const fileBuffer = fs.readFileSync(imageToAnalyze);
        const imgExt = path.extname(imageToAnalyze).toLowerCase();
        let mimeType = 'image/jpeg';
        if (imgExt === '.png') mimeType = 'image/png';
        if (imgExt === '.webp') mimeType = 'image/webp';
        if (imgExt === '.mp4') mimeType = 'video/mp4';

        const response = await this.executeWithTimeout(
          this.aiClient.models.generateContent({
            model: 'gemini-2.0-flash',
            contents: [
              {
                inlineData: {
                  data: fileBuffer.toString('base64'),
                  mimeType
                }
              },
              {
                text: `You are a world-class Hollywood Film Director and Director of Photography.
Analyze this visual frame. Return strict JSON with this exact schema:
{
  "description": "2-sentence vivid description of subject placement, camera framing (e.g. 35mm anamorphic wide), and depth of field",
  "suggestedPrompt": "a production-grade diffusion video prompt to extend or recreate this exact shot with camera motion and physical dynamics",
  "cameraMotion": "orbit" | "fpv_rush" | "zoom_in" | "pan_left" | "pan_right" | "tilt_up" | "static",
  "colorPalette": ["#hex1", "#hex2", "#hex3", "#hex4"],
  "recommendedLut": "teal_orange" | "kodak_gold" | "matrix_green" | "neon_noir" | "bleach_bypass",
  "lightingAnalysis": "concise optical analysis of key light, volumetric haze, rim highlights, and dynamic range",
  "cinematicVoiceover": "a compelling, dramatic 1-2 sentence movie voiceover narration matching the mood of this frame"
}`
              }
            ],
            config: {
              responseMimeType: 'application/json'
            }
          }),
          25000,
          'Gemini analyzeVideoOrImage'
        );

        let text = response.text?.trim() || '';
        if (text.startsWith('```')) {
          text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        }
        const firstBrace = text.indexOf('{');
        const lastBrace = text.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          text = text.substring(firstBrace, lastBrace + 1);
        }

        const parsed = JSON.parse(text);
        if (tempFrameCreated && fs.existsSync(tempFrameCreated)) {
          try { fs.unlinkSync(tempFrameCreated); } catch {}
        }

        return {
          description: parsed.description || 'Cinematic master visual captured with 35mm anamorphic optics and rich dynamic range.',
          suggestedPrompt: parsed.suggestedPrompt || '35mm anamorphic film still, wide lens, golden hour volumetric lighting with soft particle depth.',
          cameraMotion: parsed.cameraMotion || 'orbit',
          colorPalette: Array.isArray(parsed.colorPalette) && parsed.colorPalette.length > 0 ? parsed.colorPalette : ['#00f0ff', '#ff007a', '#0a0d16', '#38bdf8'],
          recommendedLut: parsed.recommendedLut || 'teal_orange',
          lightingAnalysis: parsed.lightingAnalysis || 'Natural rim lighting with volumetric shadows and balanced key.',
          cinematicVoiceover: parsed.cinematicVoiceover || 'In the silence of creation, every frame holds a universe waiting to ignite.',
          isGeminiPowered: true
        };
      } catch (e) {
        console.warn('[GeminiService] Video analysis with Gemini failed, activating Neural Scene Director:', e);
      } finally {
        if (tempFrameCreated && fs.existsSync(tempFrameCreated)) {
          try { fs.unlinkSync(tempFrameCreated); } catch {}
        }
      }
    }

    return this.generateProceduralSceneAnalysis(filePath);
  }

  private generateProceduralSceneAnalysis(filePath: string): {
    description: string;
    suggestedPrompt: string;
    cameraMotion: string;
    colorPalette: string[];
    recommendedLut: string;
    lightingAnalysis: string;
    cinematicVoiceover: string;
    isGeminiPowered: boolean;
  } {
    const name = path.basename(filePath).toLowerCase();

    if (name.includes('samurai') || name.includes('blade') || name.includes('ronin') || name.includes('duel') || name.includes('sword')) {
      return {
        description: 'Low-angle 35mm anamorphic framing centered on a disciplined stance, falling foliage in soft shallow depth-of-field.',
        suggestedPrompt: '35mm Panavision anamorphic film still: Lone warrior in rain-slicked courtyard beneath towering bamboo, high-contrast rim lighting, 8k documentary clarity.',
        cameraMotion: 'orbit',
        colorPalette: ['#e11d48', '#fbbf24', '#0f172a', '#475569'],
        recommendedLut: 'kodak_gold',
        lightingAnalysis: 'Chiaroscuro rim light with golden hour specular highlights glinting on steel edges.',
        cinematicVoiceover: 'The storm does not apologize to the bamboo. It only cuts.',
        isGeminiPowered: false
      };
    }

    if (name.includes('cyber') || name.includes('neon') || name.includes('matrix') || name.includes('city') || name.includes('spire')) {
      return {
        description: 'Vast panoramic skyline shot overlooking rain-drenched megastructure canyons, volumetric cyan mist and neon reflections.',
        suggestedPrompt: '35mm anamorphic wide establishing shot: Futuristic cyberpunk metropolis at dusk, cyan and magenta holographic billboards reflecting on wet asphalt, volumetric fog.',
        cameraMotion: 'fpv_rush',
        colorPalette: ['#06b6d4', '#ec4899', '#090d16', '#3b82f6'],
        recommendedLut: 'neon_noir',
        lightingAnalysis: 'High-contrast neon backlighting with cool cyan volumetric mist and diffuse lens halation.',
        cinematicVoiceover: 'In the city of forgotten code, only the watchers remember the sky.',
        isGeminiPowered: false
      };
    }

    if (name.includes('car') || name.includes('drift') || name.includes('race') || name.includes('speed') || name.includes('chase')) {
      return {
        description: 'Blistering kinetic tracking shot skimming inches above asphalt, twin vehicle silhouettes carving through smoke.',
        suggestedPrompt: 'Kinetic low-angle 35mm chase shot: Modified sports car executing high-angle midnight drift through expressway tunnel, tire smoke, sparks, blue nitrous flare.',
        cameraMotion: 'fpv_rush',
        colorPalette: ['#f97316', '#06b6d4', '#18181b', '#ef4444'],
        recommendedLut: 'teal_orange',
        lightingAnalysis: 'Dynamic directional sodium headlights piercing dense atmospheric tire smoke.',
        cinematicVoiceover: 'Speed is not an escape. It is the only moment where everything makes sense.',
        isGeminiPowered: false
      };
    }

    if (name.includes('space') || name.includes('star') || name.includes('orbit') || name.includes('cosmic') || name.includes('titan')) {
      return {
        description: 'Expansive 2.39:1 scope capturing planetary rings against deep indigo celestial void with crystalline star flare.',
        suggestedPrompt: 'Cinematic 70mm space documentary still: Exploration vessel drifting above methane clouds of ice giant, ethereal solar glare, photorealistic orbital physics.',
        cameraMotion: 'orbit',
        colorPalette: ['#818cf8', '#c084fc', '#020617', '#38bdf8'],
        recommendedLut: 'matrix_green',
        lightingAnalysis: 'Directional blue stellar glare with deep unpolluted cosmic shadow contrast.',
        cinematicVoiceover: 'We ventured into the dark not to escape our world, but to understand our place within it.',
        isGeminiPowered: false
      };
    }

    return {
      description: 'Cinematic master visual captured with 35mm anamorphic optics, balanced composition, and rich dynamic range.',
      suggestedPrompt: '35mm anamorphic wide shot, golden hour volumetric lighting with soft particle depth and lifelike subject dynamics.',
      cameraMotion: 'orbit',
      colorPalette: ['#00f0ff', '#ff007a', '#0a0d16', '#38bdf8'],
      recommendedLut: 'teal_orange',
      lightingAnalysis: 'High dynamic range with balanced cinematic key, soft fill, and subtle anamorphic streak flare.',
      cinematicVoiceover: 'Beyond the edge of what we know, every frame tells the story of tomorrow.',
      isGeminiPowered: false
    };
  }

  public async generateImageWithImagen(prompt: string, aspectRatio = '16:9'): Promise<Buffer | null> {
    if (!this.config.apiKey) return null;
    let mappedRatio: '16:9' | '9:16' | '1:1' | '4:3' | '3:4' = '16:9';
    if (aspectRatio === '9:16') mappedRatio = '9:16';
    else if (aspectRatio === '1:1') mappedRatio = '1:1';
    else if (aspectRatio === '4:3') mappedRatio = '4:3';

    // 1. Try Google AI Studio REST Endpoint for Imagen 3
    try {
      console.log(`[GeminiService] Requesting Imagen 3 keyframe synthesis for: "${prompt.substring(0, 60)}..."`);
      const restUrl = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(this.config.apiKey)}`;
      const restRes = await fetch(restUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: {
            sampleCount: 1,
            aspectRatio: mappedRatio,
            outputMimeType: 'image/jpeg'
          }
        })
      });

      if (restRes.ok) {
        const data = await restRes.json() as any;
        const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
        if (b64) {
          console.log('[GeminiService] Imagen 3 keyframe successfully generated via Google AI Studio API.');
          return Buffer.from(b64, 'base64');
        }
      } else {
        const errBody = await restRes.text();
        console.warn(`[GeminiService] Imagen 3 REST status ${restRes.status}:`, errBody.substring(0, 160));
      }
    } catch (restErr: any) {
      console.warn('[GeminiService] Imagen 3 REST call note:', restErr.message);
    }

    // 2. Fallback to @google/genai SDK generateImages
    if (this.aiClient) {
      try {
        const response = await this.executeWithTimeout(
          this.aiClient.models.generateImages({
            model: 'imagen-3.0-generate-002',
            prompt,
            config: {
              numberOfImages: 1,
              aspectRatio: mappedRatio,
              outputMimeType: 'image/jpeg'
            }
          }),
          30000,
          'Imagen 3 generateImages'
        );

        const imgBytes = response.generatedImages?.[0]?.image?.imageBytes;
        if (imgBytes) {
          console.log('[GeminiService] Imagen 3 keyframe successfully generated via SDK.');
          return Buffer.from(imgBytes, 'base64');
        }
      } catch (err: any) {
        console.warn('[GeminiService] Imagen 3 SDK note:', err.message);
      }
    }
    return null;
  }

  public async generateVideoWithVeo(
    prompt: string,
    options: { width?: number; height?: number; aspectRatio?: string; durationSeconds?: number } = {}
  ): Promise<Buffer | null> {
    if (!this.aiClient || !this.config.apiKey) return null;
    try {
      console.log(`[GeminiService] Requesting Google Veo 2 video synthesis for: "${prompt.substring(0, 60)}..."`);
      const ratio = options.aspectRatio === '9:16' ? '9:16' : '16:9';
      let operation = await this.executeWithTimeout(
        this.aiClient.models.generateVideos({
          model: 'veo-2.0-generate-001',
          prompt,
          config: {
            aspectRatio: ratio,
            personGeneration: 'ALLOW_ADULT',
            durationSeconds: Math.min(8, Math.max(5, Math.round(options.durationSeconds || 5)))
          }
        }),
        30000,
        'Veo 2 generateVideos'
      );

      // Poll until operation complete
      let attempts = 0;
      while (!operation.done && attempts < 60) {
        await new Promise(r => setTimeout(r, 5000));
        attempts++;
        operation = await this.aiClient.operations.getVideosOperation({ operation });
        console.log(`[GeminiService] Veo 2 poll progress (${attempts * 5}s)... done=${operation.done}`);
      }

      const videoUri = operation.response?.generatedVideos?.[0]?.video?.uri;
      if (videoUri) {
        console.log(`[GeminiService] Veo 2 video generated at URI: ${videoUri}. Downloading...`);
        const vidRes = await fetch(videoUri);
        if (vidRes.ok) {
          const arrayBuf = await vidRes.arrayBuffer();
          return Buffer.from(arrayBuf);
        }
      }
    } catch (err: any) {
      console.warn('[GeminiService] Veo 2 generation note:', err.message);
    }
    return null;
  }

  public getMinimaxApiKey(): string | undefined {
    return this.config.minimaxApiKey || process.env.MINIMAX_API_KEY;
  }

  public async validateMiniMaxKey(testKey: string): Promise<{ valid: boolean; message: string }> {
    try {
      const res = await fetch('https://api.minimaxi.chat/v1/query/video_generation?task_id=test_ping', {
        headers: { 'Authorization': `Bearer ${testKey}` },
        signal: AbortSignal.timeout(7000)
      });
      const data = await res.json().catch(() => null) as any;
      if (res.status === 401 || (data?.base_resp?.status_code === 1004)) {
        return { valid: false, message: 'MiniMax authentication failed: invalid API key' };
      }
      return { valid: true, message: 'MiniMax API key verified! Access to Hailuo Video-01 unlocked.' };
    } catch (err: any) {
      return { valid: false, message: err?.message || 'Network error connecting to MiniMax API.' };
    }
  }

  public async generateVideoWithMiniMax(
    prompt: string,
    options: {
      firstFrameImage?: string;
      onProgress?: (progressPercent: number, stage: string) => void;
    } = {}
  ): Promise<Buffer | null> {
    const key = this.getMinimaxApiKey();
    if (!key) {
      throw new Error('MiniMax API key is not configured. Please add your key in Engine / Settings or set MINIMAX_API_KEY.');
    }

    console.log(`[GeminiService] Requesting MiniMax Hailuo Video-01 generation: "${prompt.substring(0, 60)}..."`);
    options.onProgress?.(15, 'Submitting prompt to MiniMax Hailuo Cloud GPU cluster...');

    const body: any = {
      model: 'video-01',
      prompt,
      prompt_optimizer: true
    };
    if (options.firstFrameImage) {
      body.first_frame_image = options.firstFrameImage;
    }

    const submitRes = await fetch('https://api.minimaxi.chat/v1/video_generation', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!submitRes.ok) {
      const errText = await submitRes.text();
      throw new Error(`MiniMax submit error (${submitRes.status}): ${errText}`);
    }

    const submitData = await submitRes.json() as any;
    if (submitData.base_resp && submitData.base_resp.status_code !== 0) {
      throw new Error(`MiniMax error (${submitData.base_resp.status_code}): ${submitData.base_resp.status_msg}`);
    }

    const taskId = submitData.task_id;
    if (!taskId) {
      throw new Error('MiniMax API did not return a valid task_id');
    }
    console.log(`[GeminiService] MiniMax Hailuo task registered: ${taskId}. Polling for completion...`);

    // Poll for completion (up to 60 attempts at 5-second intervals = 5 mins)
    let attempts = 0;
    while (attempts < 60) {
      await new Promise(r => setTimeout(r, 5000));
      attempts++;

      const pollRes = await fetch(`https://api.minimaxi.chat/v1/query/video_generation?task_id=${taskId}`, {
        headers: { 'Authorization': `Bearer ${key}` }
      });

      if (!pollRes.ok) {
        console.warn(`[GeminiService] MiniMax poll warning (${pollRes.status})`);
        continue;
      }

      const pollData = await pollRes.json() as any;
      const status = pollData.status;
      console.log(`[GeminiService] MiniMax poll attempt ${attempts} (${attempts * 5}s): status=${status}`);

      if (status === 'Queueing') {
        options.onProgress?.(25, `MiniMax Hailuo task queued in cloud GPU cluster (${attempts * 5}s)...`);
      } else if (status === 'Processing') {
        const prog = Math.min(90, 40 + Math.floor(attempts * 1.5));
        options.onProgress?.(prog, `MiniMax Hailuo is synthesizing photorealistic frames (${prog}%)...`);
      } else if (status === 'Success') {
        options.onProgress?.(95, 'MiniMax Hailuo video rendered! Downloading high-bitrate master...');
        const downloadUrl = pollData.file_download_url;
        if (!downloadUrl) {
          throw new Error('MiniMax reported Success but returned no download URL');
        }
        const vidRes = await fetch(downloadUrl);
        if (!vidRes.ok) {
          throw new Error(`Failed to download MiniMax video from URL (${vidRes.status})`);
        }
        const arrayBuf = await vidRes.arrayBuffer();
        return Buffer.from(arrayBuf);
      } else if (status === 'Fail') {
        throw new Error(`MiniMax generation failed: ${pollData.base_resp?.status_msg || 'Unknown failure'}`);
      }
    }

    throw new Error('MiniMax video generation timed out after 5 minutes.');
  }

  public getRunwayApiKey(): string | undefined {
    return this.config.runwayApiKey || process.env.RUNWAY_API_KEY;
  }

  public async generateVideoWithRunway(
    prompt: string,
    options: {
      firstFrameImage?: string;
      onProgress?: (progressPercent: number, stage: string) => void;
    } = {}
  ): Promise<Buffer | null> {
    const key = this.getRunwayApiKey();
    if (!key) {
      throw new Error('Runway API key is not configured. Please add your key in Engine / Settings or set RUNWAY_API_KEY.');
    }

    console.log(`[GeminiService] Requesting Runway Gen-3 Alpha synthesis: "${prompt.substring(0, 60)}..."`);
    options.onProgress?.(15, 'Submitting prompt to Runway Gen-3 Cloud Cluster...');

    const body: any = {
      promptText: prompt,
      model: 'gen3a_turbo',
      duration: 5,
      ratio: '1280:768'
    };
    if (options.firstFrameImage) {
      body.promptImage = options.firstFrameImage;
    }

    const submitRes = await fetch('https://api.dev.runwayml.com/v1/tasks', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
        'X-Runway-Version': '2024-09-13',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!submitRes.ok) {
      const errText = await submitRes.text();
      throw new Error(`Runway API error (${submitRes.status}): ${errText}`);
    }

    const data = await submitRes.json() as any;
    const taskId = data.id || data.taskId;
    if (!taskId) throw new Error('Runway API did not return a valid taskId');

    let attempts = 0;
    while (attempts < 60) {
      await new Promise(r => setTimeout(r, 5000));
      attempts++;

      const pollRes = await fetch(`https://api.dev.runwayml.com/v1/tasks/${taskId}`, {
        headers: {
          'Authorization': `Bearer ${key}`,
          'X-Runway-Version': '2024-09-13'
        }
      });

      if (!pollRes.ok) continue;
      const pollData = await pollRes.json() as any;
      const status = pollData.status;

      if (status === 'PENDING' || status === 'THROTTLED') {
        options.onProgress?.(25, `Runway task queued in cloud cluster (${attempts * 5}s)...`);
      } else if (status === 'RUNNING') {
        const prog = Math.min(92, 40 + Math.floor(attempts * 1.5));
        options.onProgress?.(prog, `Runway Gen-3 is rendering cinematic output (${prog}%)...`);
      } else if (status === 'SUCCEEDED') {
        options.onProgress?.(95, 'Runway video complete! Downloading master...');
        const videoUrl = pollData.output?.[0] || pollData.artifacts?.[0]?.url;
        if (!videoUrl) throw new Error('Runway succeeded but returned no output URL');
        const vidRes = await fetch(videoUrl);
        const arrayBuf = await vidRes.arrayBuffer();
        return Buffer.from(arrayBuf);
      } else if (status === 'FAILED') {
        throw new Error(`Runway generation failed: ${pollData.failure || pollData.failureCode || 'Task failed'}`);
      }
    }
    throw new Error('Runway video generation timed out after 5 minutes.');
  }

  public getLumaApiKey(): string | undefined {
    return this.config.lumaApiKey || process.env.LUMA_API_KEY;
  }

  public async generateVideoWithLuma(
    prompt: string,
    options: {
      firstFrameImage?: string;
      onProgress?: (progressPercent: number, stage: string) => void;
    } = {}
  ): Promise<Buffer | null> {
    const key = this.getLumaApiKey();
    if (!key) {
      throw new Error('Luma API key is not configured. Please add your key in Engine / Settings or set LUMA_API_KEY.');
    }

    console.log(`[GeminiService] Requesting Luma Ray 2 Dream Machine synthesis: "${prompt.substring(0, 60)}..."`);
    options.onProgress?.(15, 'Submitting prompt to Luma Dream Machine Cloud...');

    const body: any = {
      prompt,
      aspect_ratio: '16:9',
      loop: false
    };
    if (options.firstFrameImage) {
      body.keyframes = {
        frame0: {
          type: 'image',
          url: options.firstFrameImage
        }
      };
    }

    const submitRes = await fetch('https://api.lumalabs.ai/dream-machine/v1/generations', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!submitRes.ok) {
      const errText = await submitRes.text();
      throw new Error(`Luma API error (${submitRes.status}): ${errText}`);
    }

    const data = await submitRes.json() as any;
    const generationId = data.id;
    if (!generationId) throw new Error('Luma API did not return a valid generation ID');

    let attempts = 0;
    while (attempts < 60) {
      await new Promise(r => setTimeout(r, 5000));
      attempts++;

      const pollRes = await fetch(`https://api.lumalabs.ai/dream-machine/v1/generations/${generationId}`, {
        headers: { 'Authorization': `Bearer ${key}` }
      });

      if (!pollRes.ok) continue;
      const pollData = await pollRes.json() as any;
      const state = pollData.state;

      if (state === 'queued') {
        options.onProgress?.(25, `Luma Ray 2 task queued (${attempts * 5}s)...`);
      } else if (state === 'dreaming') {
        const prog = Math.min(92, 45 + Math.floor(attempts * 1.5));
        options.onProgress?.(prog, `Luma Dream Machine is synthesizing video (${prog}%)...`);
      } else if (state === 'completed') {
        options.onProgress?.(95, 'Luma Ray 2 video complete! Downloading master...');
        const videoUrl = pollData.assets?.video;
        if (!videoUrl) throw new Error('Luma completed but returned no video asset URL');
        const vidRes = await fetch(videoUrl);
        const arrayBuf = await vidRes.arrayBuffer();
        return Buffer.from(arrayBuf);
      } else if (state === 'failed') {
        throw new Error(`Luma generation failed: ${pollData.failure_reason || 'Generation failed'}`);
      }
    }
    throw new Error('Luma video generation timed out after 5 minutes.');
  }

  public getKlingApiKey(): string | undefined {
    return this.config.klingApiKey || process.env.KLING_API_KEY;
  }

  public async generateVideoWithKling(
    prompt: string,
    options: {
      firstFrameImage?: string;
      onProgress?: (progressPercent: number, stage: string) => void;
    } = {}
  ): Promise<Buffer | null> {
    const key = this.getKlingApiKey();
    if (!key) {
      throw new Error('Kling API key is not configured. Please add your key in Engine / Settings or set KLING_API_KEY.');
    }

    console.log(`[GeminiService] Requesting Kling AI v1.6 Pro synthesis: "${prompt.substring(0, 60)}..."`);
    options.onProgress?.(15, 'Submitting prompt to Kling AI Cloud Cluster...');

    const body: any = {
      model: 'kling-v1-6',
      prompt,
      duration: '5',
      cfg_scale: 0.5,
      mode: 'pro'
    };
    if (options.firstFrameImage) {
      body.image = options.firstFrameImage;
    }

    const endpoint = options.firstFrameImage
      ? 'https://api.klingai.com/v1/videos/image2video'
      : 'https://api.klingai.com/v1/videos/text2video';

    const submitRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!submitRes.ok) {
      const errText = await submitRes.text();
      throw new Error(`Kling API error (${submitRes.status}): ${errText}`);
    }

    const data = await submitRes.json() as any;
    const taskId = data.data?.task_id || data.task_id;
    if (!taskId) throw new Error('Kling API did not return a valid task_id');

    let attempts = 0;
    while (attempts < 60) {
      await new Promise(r => setTimeout(r, 5000));
      attempts++;

      const pollUrl = options.firstFrameImage
        ? `https://api.klingai.com/v1/videos/image2video/${taskId}`
        : `https://api.klingai.com/v1/videos/text2video/${taskId}`;

      const pollRes = await fetch(pollUrl, {
        headers: { 'Authorization': `Bearer ${key}` }
      });

      if (!pollRes.ok) continue;
      const pollData = await pollRes.json() as any;
      const status = pollData.data?.task_status || pollData.task_status;

      if (status === 'submitted' || status === 'queued') {
        options.onProgress?.(25, `Kling AI task queued (${attempts * 5}s)...`);
      } else if (status === 'processing') {
        const prog = Math.min(92, 45 + Math.floor(attempts * 1.5));
        options.onProgress?.(prog, `Kling AI is rendering physics & motion (${prog}%)...`);
      } else if (status === 'succeed') {
        options.onProgress?.(95, 'Kling AI video complete! Downloading master...');
        const videoUrl = pollData.data?.task_result?.videos?.[0]?.url;
        if (!videoUrl) throw new Error('Kling reported success but returned no video URL');
        const vidRes = await fetch(videoUrl);
        const arrayBuf = await vidRes.arrayBuffer();
        return Buffer.from(arrayBuf);
      } else if (status === 'failed') {
        throw new Error(`Kling generation failed: ${pollData.data?.task_status_msg || 'Generation failed'}`);
      }
    }
    throw new Error('Kling video generation timed out after 5 minutes.');
  }
}
