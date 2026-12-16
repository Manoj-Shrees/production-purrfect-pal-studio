import path from 'node:path';
import fs from 'node:fs';
import { exec, execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

export interface ElevenLabsVoice {
  id: string;
  name: string;
  category: 'cinematic' | 'narrative' | 'commercial' | 'drama' | 'mystery' | 'authoritative';
  gender: 'male' | 'female';
  accent: string;
  description: string;
  defaultSettings: {
    stability: number; // 0.0 - 1.0
    similarityBoost: number; // 0.0 - 1.0
    style: number; // 0.0 - 1.0
  };
}

export interface SubtitleWord {
  word: string;
  start: number;
  end: number;
}

export interface SubtitleLine {
  id: number;
  start: number;
  end: number;
  text: string;
  words: SubtitleWord[];
}

export interface ElevenLabsTTSRequest {
  text: string;
  voiceId?: string;
  stability?: number;
  similarityBoost?: number;
  style?: number;
  speed?: number; // 0.7 to 1.5
}

export interface ElevenLabsTTSResponse {
  audioUrl: string;
  audioPath: string;
  duration: number;
  voiceName: string;
  isApiPowered: boolean;
  subtitles: SubtitleLine[];
}

export interface ElevenLabsSFXRequest {
  prompt: string;
  duration?: number; // seconds
}

export interface ElevenLabsSFXResponse {
  audioUrl: string;
  audioPath: string;
  duration: number;
  prompt: string;
  isApiPowered: boolean;
}

export class ElevenLabsService {
  private audioDir: string;
  private apiKey: string = '';

  public static readonly VOICES: ElevenLabsVoice[] = [
    {
      id: 'pNInz6obpgDQGcFmaJgB',
      name: 'Adam',
      category: 'cinematic',
      gender: 'male',
      accent: 'American',
      description: 'Deep, authoritative cinematic trailer voice with gravitas and weight.',
      defaultSettings: { stability: 0.55, similarityBoost: 0.85, style: 0.3 }
    },
    {
      id: '21m00Tcm4TlvDq8ikWAM',
      name: 'Rachel',
      category: 'narrative',
      gender: 'female',
      accent: 'American',
      description: 'Calm, crystalline, articulate professional documentary narrator.',
      defaultSettings: { stability: 0.65, similarityBoost: 0.75, style: 0.15 }
    },
    {
      id: 'ErXwobaYiN019PkySvjV',
      name: 'Antoni',
      category: 'commercial',
      gender: 'male',
      accent: 'American',
      description: 'Dynamic, modern commercial presenter with high clarity and energy.',
      defaultSettings: { stability: 0.5, similarityBoost: 0.8, style: 0.2 }
    },
    {
      id: 'EXAVITQu4vr4xnSDxMaL',
      name: 'Bella',
      category: 'drama',
      gender: 'female',
      accent: 'American',
      description: 'Warm, deeply emotive, intimate storytelling voice for cinematic drama.',
      defaultSettings: { stability: 0.45, similarityBoost: 0.75, style: 0.4 }
    },
    {
      id: 'piTKgcLEGmPE4e6mEKli',
      name: 'Nicole',
      category: 'mystery',
      gender: 'female',
      accent: 'American',
      description: 'Whispery, haunting, atmospheric voice ideal for thrillers and sci-fi.',
      defaultSettings: { stability: 0.4, similarityBoost: 0.8, style: 0.45 }
    },
    {
      id: 'JBFqnCBsd6RMkjVDRZzb',
      name: 'George',
      category: 'authoritative',
      gender: 'male',
      accent: 'British',
      description: 'Sophisticated, classic British documentary and cinematic narrator.',
      defaultSettings: { stability: 0.7, similarityBoost: 0.8, style: 0.1 }
    },
    {
      id: 'jsCqWAovK2LkecY7zXl4',
      name: 'Freya',
      category: 'commercial',
      gender: 'female',
      accent: 'American',
      description: 'Youthful, vibrant, energetic modern video creator tone.',
      defaultSettings: { stability: 0.5, similarityBoost: 0.75, style: 0.25 }
    },
    {
      id: 'IKne3meq5aSn9XLyUdCD',
      name: 'Charlie',
      category: 'cinematic',
      gender: 'male',
      accent: 'Australian',
      description: 'Rugged, gravelly action hero tone with grit and authenticity.',
      defaultSettings: { stability: 0.6, similarityBoost: 0.85, style: 0.35 }
    }
  ];

  constructor(private storageDir: string) {
    this.audioDir = path.join(this.storageDir, 'audio');
    if (!fs.existsSync(this.audioDir)) {
      fs.mkdirSync(this.audioDir, { recursive: true });
    }
  }

  public setApiKey(key: string) {
    this.apiKey = key.trim();
  }

  public getVoices(): ElevenLabsVoice[] {
    return ElevenLabsService.VOICES;
  }

  /**
   * Synthesize Speech via ElevenLabs Cloud API or High-Fidelity Studio Simulation
   */
  public async synthesizeSpeech(req: ElevenLabsTTSRequest): Promise<ElevenLabsTTSResponse> {
    const text = (req.text || '').trim();
    if (!text) {
      throw new Error('Narration dialogue text cannot be empty.');
    }

    const voice = ElevenLabsService.VOICES.find(v => v.id === req.voiceId || v.name.toLowerCase() === (req.voiceId || '').toLowerCase()) || ElevenLabsService.VOICES[0];
    const stability = typeof req.stability === 'number' ? Math.max(0, Math.min(1, req.stability)) : voice.defaultSettings.stability;
    const similarityBoost = typeof req.similarityBoost === 'number' ? Math.max(0, Math.min(1, req.similarityBoost)) : voice.defaultSettings.similarityBoost;
    const style = typeof req.style === 'number' ? Math.max(0, Math.min(1, req.style)) : voice.defaultSettings.style;
    const speed = typeof req.speed === 'number' ? Math.max(0.7, Math.min(1.5, req.speed)) : 1.0;

    const audioFilename = `elevenlabs_vo_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.wav`;
    const outputPath = path.join(this.audioDir, audioFilename);

    let isApiPowered = false;

    // 1. Attempt Official ElevenLabs Cloud API if key is present
    if (this.apiKey) {
      try {
        console.log(`[ElevenLabsService] Calling ElevenLabs API for voice '${voice.name}' (${voice.id})...`);
        const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice.id}?output_format=mp3_44100_128`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'xi-api-key': this.apiKey
          },
          body: JSON.stringify({
            text,
            model_id: 'eleven_multilingual_v2',
            voice_settings: {
              stability,
              similarity_boost: similarityBoost,
              style,
              use_speaker_boost: true
            }
          })
        });

        if (response.ok) {
          const arrayBuffer = await response.arrayBuffer();
          const tmpMp3 = path.join(this.audioDir, `temp_el_${Date.now()}.mp3`);
          fs.writeFileSync(tmpMp3, Buffer.from(arrayBuffer));

          // Convert to 44.1kHz stereo WAV for pristine studio mixing
          const speedFilter = speed !== 1.0 ? `-filter:a "atempo=${speed.toFixed(3)}"` : '';
          await execAsync(`ffmpeg -y -i "${tmpMp3}" ${speedFilter} -ar 44100 -ac 2 "${outputPath}"`);
          try { fs.unlinkSync(tmpMp3); } catch {}

          isApiPowered = true;
          console.log(`[ElevenLabsService] ElevenLabs API voice synthesized successfully.`);
        } else {
          const errText = await response.text();
          console.warn(`[ElevenLabsService] ElevenLabs API returned ${response.status}: ${errText}. Falling back to high-grade studio synthesizer.`);
        }
      } catch (apiErr) {
        console.warn('[ElevenLabsService] Network / API error with ElevenLabs API:', apiErr);
      }
    }

    // 2. High-Grade Studio Acoustic Synthesizer Fallback (Zero Setup Required)
    if (!isApiPowered) {
      console.log(`[ElevenLabsService] Synthesizing acoustic studio profile for '${voice.name}'...`);
      const tmpAiff = path.join(this.audioDir, `temp_say_${Date.now()}.aiff`);
      const safeText = text.replace(/"/g, '\\"').replace(/\$/g, '\\$');

      // Determine system voice and rate
      let macVoice = 'Daniel';
      let pitchFilter = 'asetrate=44100';
      let eqFilter = 'firequalizer=gain=\'0\'';

      switch (voice.name) {
        case 'Adam':
          macVoice = 'Alex';
          // Deep cinematic chest resonance: lower pitch -2 semitones, 100Hz bass warmth, presence boost
          pitchFilter = 'asetrate=44100*0.92,aresample=44100';
          eqFilter = 'equalizer=f=95:width_type=h:width=60:g=6,equalizer=f=3200:width_type=h:width=500:g=3';
          break;
        case 'Rachel':
          macVoice = 'Samantha';
          // Polished documentary tone: warm neutral, soft de-esser air at 8kHz
          pitchFilter = 'asetrate=44100*0.98,aresample=44100';
          eqFilter = 'equalizer=f=250:width_type=h:width=120:g=2,equalizer=f=8000:width_type=h:width=1500:g=2.5';
          break;
        case 'Bella':
          macVoice = 'Samantha';
          // Warm intimate drama: gentle low-end bloom and softer high end
          pitchFilter = 'asetrate=44100*0.95,aresample=44100';
          eqFilter = 'equalizer=f=180:width_type=h:width=100:g=4,equalizer=f=4500:width_type=h:width=1000:g=2';
          break;
        case 'Nicole':
          macVoice = 'Samantha';
          // Whispering mystery: airy treble sheen, highpass to cut boominess
          pitchFilter = 'asetrate=44100*1.04,aresample=44100';
          eqFilter = 'highpass=f=220,equalizer=f=10000:width_type=h:width=2000:g=5';
          break;
        case 'George':
          macVoice = 'Daniel';
          // British articulate: crisp mid-range diction at 2.5kHz
          pitchFilter = 'asetrate=44100*0.97,aresample=44100';
          eqFilter = 'equalizer=f=2400:width_type=h:width=400:g=3.5';
          break;
        case 'Charlie':
          macVoice = 'Daniel';
          // Gravelly action hero: deep rumble -3 semitones and punchy low-mids
          pitchFilter = 'asetrate=44100*0.88,aresample=44100';
          eqFilter = 'equalizer=f=80:width_type=h:width=50:g=7,equalizer=f=250:width_type=h:width=100:g=3';
          break;
        case 'Antoni':
        case 'Freya':
        default:
          macVoice = voice.gender === 'female' ? 'Samantha' : 'Alex';
          pitchFilter = 'asetrate=44100';
          eqFilter = 'equalizer=f=3000:width_type=h:width=600:g=2';
          break;
      }

      const calculatedRate = Math.round(165 * speed);
      const sayCmd = `say -v "${macVoice}" -r ${calculatedRate} -o "${tmpAiff}" "${safeText}"`;
      await execAsync(sayCmd);

      // Apply studio acoustic filter chain
      const filterChain = `${pitchFilter},${eqFilter},volume=1.4`;
      await execAsync(`ffmpeg -y -i "${tmpAiff}" -filter:a "${filterChain}" -ar 44100 -ac 2 "${outputPath}"`);
      try { fs.unlinkSync(tmpAiff); } catch {}
    }

    // Inspect duration
    const probe = await this.probeAudio(outputPath);
    const duration = probe.duration || 3.0;

    // Generate precise word-level subtitle timing for dynamic animated captions
    const subtitles = this.generateSubtitleWordTimings(text, duration);

    return {
      audioUrl: `/api/editor/audio/${audioFilename}`,
      audioPath: outputPath,
      duration,
      voiceName: voice.name,
      isApiPowered,
      subtitles
    };
  }

  /**
   * Synthesize Cinematic AI Sound Effects (SFX) via ElevenLabs or Procedural Foley Engine
   */
  public async synthesizeSoundFX(req: ElevenLabsSFXRequest): Promise<ElevenLabsSFXResponse> {
    const prompt = (req.prompt || '').trim() || 'cinematic sub bass drop';
    const duration = Math.max(1, Math.min(10, req.duration || 3.5));
    const audioFilename = `elevenlabs_sfx_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.wav`;
    const outputPath = path.join(this.audioDir, audioFilename);

    let isApiPowered = false;

    // 1. Attempt Official ElevenLabs Sound Effects API if key is present
    if (this.apiKey) {
      try {
        console.log(`[ElevenLabsService] Calling ElevenLabs SFX API for prompt: "${prompt}"...`);
        const response = await fetch('https://api.elevenlabs.io/v1/sound-effects', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'xi-api-key': this.apiKey
          },
          body: JSON.stringify({
            text: prompt,
            duration_seconds: duration,
            prompt_influence: 0.75
          })
        });

        if (response.ok) {
          const arrayBuffer = await response.arrayBuffer();
          const tmpMp3 = path.join(this.audioDir, `temp_sfx_${Date.now()}.mp3`);
          fs.writeFileSync(tmpMp3, Buffer.from(arrayBuffer));

          await execAsync(`ffmpeg -y -i "${tmpMp3}" -ar 44100 -ac 2 "${outputPath}"`);
          try { fs.unlinkSync(tmpMp3); } catch {}

          isApiPowered = true;
          console.log('[ElevenLabsService] ElevenLabs SFX synthesized successfully via cloud.');
        } else {
          const errText = await response.text();
          console.warn(`[ElevenLabsService] ElevenLabs SFX API returned ${response.status}: ${errText}. Using local Foley engine.`);
        }
      } catch (apiErr) {
        console.warn('[ElevenLabsService] Error calling ElevenLabs SFX API:', apiErr);
      }
    }

    // 2. Multi-Category Procedural Foley Engine Fallback
    if (!isApiPowered) {
      const p = prompt.toLowerCase();
      let filter: string;

      if (p.includes('horn') || p.includes('brass') || p.includes('braam') || p.includes('inception')) {
        // Inception-style deep apocalyptic cinematic brass braam
        filter = `aevalsrc=0.45*sin(2*PI*58*t)*exp(-0.35*t)+0.3*sin(2*PI*116*t)*exp(-0.5*t)+0.22*sin(2*PI*174*t)*exp(-0.8*t)+0.1*sin(2*PI*232*t)*exp(-1.2*t):d=${duration}:s=44100[a];[a]lowpass=f=450,flanger=delay=6:depth=4:regen=40,volume=2.2`;
      } else if (p.includes('whoosh') || p.includes('flyby') || p.includes('pass') || p.includes('swoosh') || p.includes('air')) {
        // High-speed cinematic camera whoosh / air rush with dynamic filter sweep
        filter = `anoisesrc=d=${duration}:c=white:r=44100:a=0.5[n];[n]bandpass=f='800+2200*sin(PI*t/${duration})':width_type=h:w=600,flanger=delay=3:depth=2:regen=50,volume='2.5*sin(PI*t/${duration})'`;
      } else if (p.includes('laser') || p.includes('blast') || p.includes('plasma') || p.includes('sci-fi') || p.includes('beam')) {
        // Sci-Fi high-energy laser beam discharge
        filter = `aevalsrc=0.5*sin(2*PI*(2400-2200*pow(t/${duration}\\,0.4))*t)*exp(-2.5*t)+0.2*sin(2*PI*1200*t)*exp(-5*t):d=${duration}:s=44100[a];[a]flanger=delay=2:depth=2:regen=65,volume=1.8`;
      } else if (p.includes('thunder') || p.includes('explosion') || p.includes('boom') || p.includes('detonation')) {
        // Deep thunderous sub-bass explosion with long natural rumble
        filter = `aevalsrc=0.7*sin(2*PI*(65-35*t/${duration})*t)*exp(-0.8*t):d=${duration}:s=44100[sub];anoisesrc=d=${duration}:c=pink:r=44100:a=0.4[n];[n]lowpass=f=350,volume='exp(-0.6*t)'[tail];[sub][tail]amix=inputs=2:weights='1 0.7'[a];[a]volume=2.2`;
      } else if (p.includes('riser') || p.includes('tension') || p.includes('buildup') || p.includes('suspense')) {
        // Cinematic suspense riser: logarithmic frequency sweep into climax
        filter = `aevalsrc=0.4*sin(2*PI*(80+1800*pow(t/${duration}\\,2.2))*t)*pow(t/${duration}\\,1.4)+0.25*sin(2*PI*(160+3600*pow(t/${duration}\\,2.2))*t)*pow(t/${duration}\\,1.8):d=${duration}:s=44100[a];[a]flanger=delay=5:depth=4:regen=55,volume=1.7`;
      } else if (p.includes('heart') || p.includes('pulse') || p.includes('beat')) {
        // Physiological adrenaline heartbeat rhythm (lub-dub)
        filter = `aevalsrc=0.6*sin(2*PI*60*t)*(exp(-25*mod(t\\,0.85))+0.5*exp(-30*mod(max(0\\,t-0.2)\\,0.85))):d=${duration}:s=44100[a];[a]lowpass=f=120,volume=2.4`;
      } else if (p.includes('sword') || p.includes('metal') || p.includes('blade') || p.includes('clash')) {
        // Metallic blade unsheath shimmer with high resonant ring
        filter = `aevalsrc=0.35*sin(2*PI*1850*t)*exp(-1.2*t)+0.25*sin(2*PI*3420*t)*exp(-2.0*t)+0.15*sin(2*PI*5600*t)*exp(-3.5*t):d=${duration}:s=44100[a];[a]flanger=delay=3:depth=2:regen=60,volume=1.6`;
      } else if (p.includes('vinyl') || p.includes('crackle') || p.includes('lofi') || p.includes('retro')) {
        // Warm nostalgic analog vinyl crackle and record player dust
        filter = `anoisesrc=d=${duration}:c=brown:r=44100:a=0.15[b];anoisesrc=d=${duration}:c=white:r=44100:a=0.08[w];[w]highpass=f=3500,volume='(gt(random(0)\\,0.985)*3.0)'[pops];[b][pops]amix=inputs=2[a];[a]lowpass=f=2500,volume=1.8`;
      } else {
        // Sub-bass impact drop default
        filter = `aevalsrc=0.65*sin(2*PI*(50-25*t/${duration})*t)*exp(-1.2*t)+0.2*sin(2*PI*100*t)*exp(-2.8*t):d=${duration}:s=44100[a];[a]lowpass=f=130,volume=2.0`;
      }

      console.log(`[ElevenLabsService] Generating procedural Foley SFX for prompt '${prompt}' (${duration}s)...`);
      await execFileAsync('ffmpeg', ['-y', '-f', 'lavfi', '-i', filter, '-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2', outputPath]);
    }

    const probe = await this.probeAudio(outputPath);
    return {
      audioUrl: `/api/editor/audio/${audioFilename}`,
      audioPath: outputPath,
      duration: probe.duration || duration,
      prompt,
      isApiPowered
    };
  }

  /**
   * Generates timestamped word intervals for animated ElevenLabs / TikTok caption styles
   */
  public generateSubtitleWordTimings(text: string, totalDuration: number): SubtitleLine[] {
    const cleanText = text.trim();
    if (!cleanText) return [];

    // Split into sentences or clauses
    const sentenceChunks = cleanText.split(/(?<=[.!?,\n])\s+/).filter(Boolean);
    const lines: SubtitleLine[] = [];

    // Count total words
    const allWords = cleanText.split(/\s+/).filter(Boolean);
    const totalWords = Math.max(1, allWords.length);
    const timePerWord = totalDuration / totalWords;

    let currentElapsed = 0;
    let lineId = 1;

    for (const chunk of (sentenceChunks.length > 0 ? sentenceChunks : [cleanText])) {
      const wordsInChunk = chunk.split(/\s+/).filter(Boolean);
      if (wordsInChunk.length === 0) continue;

      const chunkDuration = wordsInChunk.length * timePerWord;
      const lineStart = currentElapsed;
      const lineEnd = Math.min(totalDuration, currentElapsed + chunkDuration);

      const wordList: SubtitleWord[] = [];
      let wordStart = lineStart;

      for (let i = 0; i < wordsInChunk.length; i++) {
        const w = wordsInChunk[i];
        const wEnd = Math.min(totalDuration, wordStart + timePerWord);
        wordList.push({
          word: w,
          start: Math.round(wordStart * 100) / 100,
          end: Math.round(wEnd * 100) / 100
        });
        wordStart = wEnd;
      }

      lines.push({
        id: lineId++,
        start: Math.round(lineStart * 100) / 100,
        end: Math.round(lineEnd * 100) / 100,
        text: chunk,
        words: wordList
      });

      currentElapsed = lineEnd;
    }

    return lines;
  }

  private async probeAudio(filePath: string): Promise<{ duration: number }> {
    try {
      const { stdout } = await execAsync(
        `ffprobe -v error -show_entries format=duration -of json "${filePath}"`
      );
      const data = JSON.parse(stdout);
      return { duration: parseFloat(data.format?.duration || '0') };
    } catch {
      return { duration: 3.0 };
    }
  }
}
