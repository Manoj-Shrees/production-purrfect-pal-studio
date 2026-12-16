import path from 'node:path';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import { spawn, exec, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { MovieScene, ShortMovieProject, ShortMovieService } from './short-movie.service.js';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

export interface TrimOptions {
  videoPath: string;
  startTime: number;
  endTime: number;
}

export interface MuxAudioOptions {
  videoPath: string;
  audioPath: string;
  videoVolume?: number; // 0.0 to 1.0
  audioVolume?: number; // 0.0 to 2.0
}

export interface SpeechOptions {
  text: string;
  voice?: string;
  rate?: number; // words per min (e.g. 150-200)
}

export interface SoundFXOptions {
  type: 'sub_bass' | 'riser' | 'ambient_drone' | 'rain_city' | 'cosmic_pulse';
  prompt?: string;
  duration?: number;
}

export interface ExportMasterOptions {
  videoPath: string;
  startTime?: number;
  endTime?: number;
  speed?: number; // 0.25 to 4.0
  lut?: string; // 'none' | 'teal_orange' | 'kodak_film' | 'bleach_bypass' | 'cyberpunk' | 'noir'
  brightness?: number; // -0.5 to 0.5
  contrast?: number; // 0.5 to 2.0
  saturation?: number; // 0.0 to 2.5
  temperature?: number; // -1.0 to 1.0
  vignette?: boolean;
  flipHorizontal?: boolean;
  resolution?: 'original' | '1080p' | '720p';
  audioPath?: string;
  videoVolume?: number;
  audioVolume?: number;
  sfxPath?: string;
  sfxVolume?: number;
  bgmPath?: string;
  bgmVolume?: number;
  watermarkText?: string;
  watermarkPosition?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center';
  watermarkOpacity?: number;
}

export interface ScriptParseResult {
  title: string;
  genre: string;
  logline: string;
  scenes: MovieScene[];
}

export class VideoEditorService {
  private audioDir: string;
  private editsDir: string;
  private outputsDir: string;

  constructor(
    private storageDir: string,
    private shortMovieService: ShortMovieService
  ) {
    this.audioDir = path.join(this.storageDir, 'audio');
    this.editsDir = path.join(this.storageDir, 'edits');
    this.outputsDir = path.join(this.storageDir, 'outputs');

    for (const dir of [this.audioDir, this.editsDir, this.outputsDir]) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }

  /**
   * Inspect audio/video stream information using ffprobe
   */
  async probeMedia(filePath: string): Promise<{ duration: number; hasAudio: boolean; hasVideo: boolean; width?: number; height?: number }> {
    try {
      const { stdout } = await execAsync(
        `ffprobe -v error -show_entries format=duration:stream=codec_type,width,height -of json "${filePath}"`
      );
      const data = JSON.parse(stdout);
      const duration = parseFloat(data.format?.duration || '0');
      const streams = data.streams || [];
      const hasAudio = streams.some((s: any) => s.codec_type === 'audio');
      const videoStream = streams.find((s: any) => s.codec_type === 'video');

      return {
        duration,
        hasAudio,
        hasVideo: !!videoStream,
        width: videoStream?.width,
        height: videoStream?.height
      };
    } catch (err: any) {
      console.warn('[VideoEditorService] probeMedia error:', err.message);
      return { duration: 0, hasAudio: false, hasVideo: true };
    }
  }

  /**
   * Trim / Cut video segment with frame-accurate re-encoding
   */
  async trimVideo(opts: TrimOptions): Promise<{ outputVideoUrl: string; outputVideoPath: string; duration: number }> {
    const { videoPath, startTime, endTime } = opts;
    if (!fs.existsSync(videoPath)) {
      throw new Error(`Input video not found: ${videoPath}`);
    }

    if (endTime <= startTime) {
      throw new Error('End time must be greater than start time.');
    }

    const duration = endTime - startTime;
    const outputFilename = `trim_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.mp4`;
    const outputPath = path.join(this.editsDir, outputFilename);

    // Fast and frame-accurate seek: -ss before -i for fast jump, -to for precise end
    const probe = await this.probeMedia(videoPath);
    let cmd: string;

    if (probe.hasAudio) {
      cmd = `ffmpeg -y -ss ${startTime.toFixed(3)} -to ${endTime.toFixed(3)} -i "${videoPath}" -c:v libx264 -pix_fmt yuv420p -preset fast -c:a aac -b:a 192k -avoid_negative_ts make_zero -movflags +faststart "${outputPath}"`;
    } else {
      cmd = `ffmpeg -y -ss ${startTime.toFixed(3)} -to ${endTime.toFixed(3)} -i "${videoPath}" -c:v libx264 -pix_fmt yuv420p -preset fast -an -avoid_negative_ts make_zero -movflags +faststart "${outputPath}"`;
    }

    console.log(`[VideoEditorService] Trimming video: ${startTime}s to ${endTime}s -> ${outputPath}`);
    await execAsync(cmd);

    const outProbe = await this.probeMedia(outputPath);
    return {
      outputVideoPath: outputPath,
      outputVideoUrl: `/api/editor/video/${outputFilename}`,
      duration: outProbe.duration || duration
    };
  }

  /**
   * Add custom audio track or soundtrack to video, with independent volume controls
   */
  async muxAudio(opts: MuxAudioOptions): Promise<{ outputVideoUrl: string; outputVideoPath: string; duration: number }> {
    const { videoPath, audioPath, videoVolume = 0.5, audioVolume = 1.0 } = opts;

    if (!fs.existsSync(videoPath)) {
      throw new Error(`Video file not found: ${videoPath}`);
    }
    if (!fs.existsSync(audioPath)) {
      throw new Error(`Audio file not found: ${audioPath}`);
    }

    const outputFilename = `mux_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.mp4`;
    const outputPath = path.join(this.editsDir, outputFilename);

    const probe = await this.probeMedia(videoPath);
    let cmd: string;

    if (probe.hasAudio && videoVolume > 0.02) {
      // Both video and audio have sound: mix them together
      const filter = `[0:a]volume=${videoVolume.toFixed(2)}[va];[1:a]volume=${audioVolume.toFixed(2)}[aa];[va][aa]amix=inputs=2:duration=first[aout]`;
      cmd = `ffmpeg -y -i "${videoPath}" -i "${audioPath}" -filter_complex "${filter}" -map 0:v -map "[aout]" -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart "${outputPath}"`;
    } else {
      // Video has no audio or user muted original video audio
      const filter = `[1:a]volume=${audioVolume.toFixed(2)}[aout]`;
      cmd = `ffmpeg -y -i "${videoPath}" -i "${audioPath}" -filter_complex "${filter}" -map 0:v -map "[aout]" -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart "${outputPath}"`;
    }

    console.log(`[VideoEditorService] Muxing audio to video -> ${outputPath}`);
    await execAsync(cmd);

    const outProbe = await this.probeMedia(outputPath);
    return {
      outputVideoPath: outputPath,
      outputVideoUrl: `/api/editor/video/${outputFilename}`,
      duration: outProbe.duration
    };
  }

  /**
   * Create voiceover narration from script text using high-fidelity speech synthesis
   */
  async synthesizeSpeech(opts: SpeechOptions): Promise<{ audioUrl: string; audioPath: string; duration: number; text: string }> {
    const text = (opts.text || '').trim();
    if (!text) {
      throw new Error('Script text cannot be empty for voiceover synthesis.');
    }

    const voice = opts.voice || 'Daniel'; // Daniel, Samantha, Fred, Karen, Alex
    const rate = opts.rate || 165; // Normal speech rate
    const audioFilename = `speech_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.wav`;
    const outputPath = path.join(this.audioDir, audioFilename);
    const tmpAiff = path.join(this.audioDir, `temp_${Date.now()}.aiff`);

    // Clean text of quotes and special characters for shell safety
    const safeText = text.replace(/"/g, '\\"').replace(/\$/g, '\\$');

    console.log(`[VideoEditorService] Synthesizing speech with voice '${voice}': "${text.substring(0, 40)}..."`);
    const sayCmd = `say -v "${voice}" -r ${rate} -o "${tmpAiff}" "${safeText}"`;
    await execAsync(sayCmd);

    // Convert high-quality uncompressed AIFF to 44.1kHz stereo WAV
    const convCmd = `ffmpeg -y -i "${tmpAiff}" -ar 44100 -ac 2 "${outputPath}"`;
    await execAsync(convCmd);

    try {
      if (fs.existsSync(tmpAiff)) {
        fs.unlinkSync(tmpAiff);
      }
    } catch {}

    const probe = await this.probeMedia(outputPath);
    return {
      audioUrl: `/api/editor/audio/${audioFilename}`,
      audioPath: outputPath,
      duration: probe.duration || 3.0,
      text
    };
  }

  /**
   * Synthesize atmospheric soundscapes and sound FX from script/prompt
   */
  async synthesizeSoundFX(opts: SoundFXOptions): Promise<{ audioUrl: string; audioPath: string; duration: number; type: string }> {
    const type = opts.type || 'sub_bass';
    const duration = opts.duration || 4.0;
    const audioFilename = `sfx_${type}_${Date.now()}.wav`;
    const outputPath = path.join(this.audioDir, audioFilename);

    let filter: string;
    switch (type) {
      case 'sub_bass':
        // 45Hz sub-bass impact drop with exponential pitch glide and room resonance
        filter = `aevalsrc=0.6*sin(2*PI*(45-20*t/${duration})*t)*exp(-1.5*t)+0.15*sin(2*PI*90*t)*exp(-3*t):d=${duration}:s=44100[a];[a]lowpass=f=120,volume=1.8`;
        break;

      case 'riser':
        // Sci-Fi cinematic tension riser: frequency sweeps from 90Hz to 1800Hz with volume swell
        filter = `aevalsrc=0.45*sin(2*PI*(90+1710*pow(t/${duration}\\,2))*t)*pow(t/${duration}\\,1.5)+0.2*sin(2*PI*(180+3400*pow(t/${duration}\\,2))*t)*pow(t/${duration}\\,1.8):d=${duration}:s=44100[a];[a]flanger=delay=4:depth=3:regen=50:width=80,volume=1.4`;
        break;

      case 'ambient_drone':
        // Ethereal dark ambient drone in D minor with stereo shimmer
        filter = `aevalsrc=0.3*sin(2*PI*73.4*t)+0.22*sin(2*PI*110.0*t)+0.18*sin(2*PI*146.8*t)+0.08*sin(2*PI*293.6*t):d=${duration}:s=44100[a];[a]lowpass=f=800,volume=1.6`;
        break;

      case 'rain_city':
        // Cyberpunk city rain: filtered brownian/pink noise with subtle low frequency rumble
        filter = `anoisesrc=d=${duration}:c=pink:r=44100:a=0.35[a];[a]lowpass=f=2200,highpass=f=350,volume=1.5`;
        break;

      case 'cosmic_pulse':
      default:
        // Evolving celestial cosmic harmonic sweep with LFO modulation
        filter = `aevalsrc=0.28*sin(2*PI*(220+40*sin(2*PI*0.5*t))*t)+0.2*sin(2*PI*(330+60*sin(2*PI*0.5*t))*t)+0.12*sin(2*PI*550*t):d=${duration}:s=44100[a];[a]flanger=delay=8:depth=5:regen=60,volume=1.4`;
        break;
    }

    console.log(`[VideoEditorService] Synthesizing Sound FX '${type}' (${duration}s) -> ${outputPath}`);
    await execFileAsync('ffmpeg', ['-y', '-f', 'lavfi', '-i', filter, '-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2', outputPath]);

    const probe = await this.probeMedia(outputPath);
    return {
      audioUrl: `/api/editor/audio/${audioFilename}`,
      audioPath: outputPath,
      duration: probe.duration || duration,
      type
    };
  }

  /**
   * Intelligently parse raw screenplay or narrative script into structured video scenes
   */
  parseScriptToScenes(scriptText: string, title?: string, genre?: string): ScriptParseResult {
    const raw = scriptText.trim();
    if (!raw) {
      throw new Error('Script text is empty.');
    }

    const detectedTitle = title || this.extractTitle(raw) || 'Script to Video Production';
    const detectedGenre = genre || this.detectGenre(raw);
    const scenes: MovieScene[] = [];

    // Split by common script demarcations: "Scene 1", "Act I", "EXT.", "INT.", or double linebreaks
    const rawBlocks = raw.split(/(?=(?:Scene\s*\d+|Act\s*[IVX]+|INT\.|EXT\.|SHOT\s*\d+))/i);
    const filteredBlocks = rawBlocks.filter(b => b.trim().length > 15);

    const blocksToProcess = filteredBlocks.length >= 2 
      ? filteredBlocks 
      : raw.split(/\n\s*\n/).filter(b => b.trim().length > 10);

    const cameraCycle: Array<MovieScene['cameraMotion']> = ['fpv_rush', 'zoom_in', 'orbit', 'pan_right', 'tilt_up'];
    const transitionCycle: Array<MovieScene['transition']> = ['fade', 'fadeblack', 'radial', 'cut'];

    for (let i = 0; i < Math.min(blocksToProcess.length, 6); i++) {
      const block = blocksToProcess[i].trim();
      const lines = block.split('\n').map(l => l.trim()).filter(Boolean);

      // Extract title/heading
      let sceneTitle = `Act ${i + 1} — Scene ${i + 1}`;
      if (lines[0] && (lines[0].toLowerCase().startsWith('scene') || lines[0].toLowerCase().startsWith('act') || lines[0].includes('.'))) {
        sceneTitle = lines[0].replace(/^#+\s*/, '').substring(0, 45);
      }

      // Separate dialogue / voiceover and Foley SFX from visual action descriptions
      let visualPrompt = '';
      let narrationSubtitle = '';
      let sfxNotes: string[] = [];

      for (const line of lines) {
        // Detect sound FX cues: [SFX: gunshot, explosion] or SFX: whoosh
        if (/^\[?sfx:\s*(.*?)\]?$/i.test(line)) {
          const match = line.match(/^\[?sfx:\s*(.*?)\]?$/i);
          if (match && match[1]) sfxNotes.push(match[1]);
          continue;
        }

        // Detect dialogue or narration: Narrator:, VO:, or Character (VO): "dialogue"
        const dialogMatch = line.match(/^([A-Za-z0-9_\s]+(?:\s*\([A-Za-z\s]+\))?):\s*(.+)$/i);
        if (dialogMatch && !line.toLowerCase().startsWith('scene') && !line.toLowerCase().startsWith('act') && !line.toLowerCase().startsWith('shot')) {
          const speaker = dialogMatch[1].trim();
          const speech = dialogMatch[2].replace(/^["']|["']$/g, '').trim();
          if (speaker.toLowerCase().includes('narrator') || speaker.toLowerCase().includes('vo') || speaker.toLowerCase().includes('voiceover')) {
            narrationSubtitle = speech;
          } else {
            narrationSubtitle = `${speaker}: "${speech}"`;
          }
        } else if (line.startsWith('"') && line.endsWith('"')) {
          narrationSubtitle = line.replace(/^"|"$/g, '');
        } else if (!visualPrompt && !line.toLowerCase().startsWith('scene') && !line.toLowerCase().startsWith('act') && !line.toLowerCase().startsWith('shot') && !line.toLowerCase().startsWith('title:') && !line.toLowerCase().startsWith('genre:')) {
          visualPrompt = line;
        } else if (line.length > 20 && !visualPrompt) {
          visualPrompt = line;
        }
      }

      if (!visualPrompt) {
        visualPrompt = block.substring(0, 180);
      }
      if (!narrationSubtitle) {
        narrationSubtitle = lines.find(l => l.length > 20 && l !== visualPrompt) || visualPrompt.substring(0, 100);
      }

      // Assign theme based on prompt keywords, incorporating action subgenres
      const pLower = (visualPrompt + ' ' + block).toLowerCase();
      let theme = 'cyberpunk';
      if (pLower.includes('chase') || pLower.includes('drift') || pLower.includes('pursuit') || pLower.includes('racing') || pLower.includes('expressway')) {
        theme = 'action_chase';
      } else if (pLower.includes('combat') || pLower.includes('katana') || pLower.includes('samurai') || pLower.includes('duel') || pLower.includes('sword') || pLower.includes('knight') || pLower.includes('clash') || pLower.includes('axe')) {
        theme = 'action_combat';
      } else if (pLower.includes('heist') || pLower.includes('infiltrat') || pLower.includes('breach') || pLower.includes('vault') || pLower.includes('tactical') || pLower.includes('bunker')) {
        theme = 'action_heist';
      } else if (pLower.includes('space') || pLower.includes('orbital') || pLower.includes('saturn') || pLower.includes('titan') || pLower.includes('star') || pLower.includes('singularity')) {
        theme = 'action_scifi';
      } else if (pLower.includes('action') || pLower.includes('gunshot') || pLower.includes('explosion') || pLower.includes('fire')) {
        theme = 'action';
      } else if (pLower.includes('canyon') || pLower.includes('waterfall') || pLower.includes('river') || pLower.includes('cave')) {
        theme = 'canyon';
      } else if (pLower.includes('mountain') || pLower.includes('nature') || pLower.includes('forest') || pLower.includes('sunset')) {
        theme = 'mountain';
      } else if (pLower.includes('raven') || pLower.includes('bird') || pLower.includes('kine')) {
        theme = 'raven';
      }

      const sfxCueText = sfxNotes.length > 0 ? ` [SFX: ${sfxNotes.join(', ')}]` : '';
      const promptWithDialogue = `${visualPrompt.replace(/^#+\s*/, '').substring(0, 220)}${sfxCueText}${narrationSubtitle ? ` | VO: "${narrationSubtitle}"` : ''}`;

      scenes.push({
        id: `scene_${i + 1}_${Date.now()}`,
        title: sceneTitle,
        prompt: `Cinematic movie shot: ${promptWithDialogue}`,
        cameraMotion: cameraCycle[i % cameraCycle.length],
        duration: 32.0,
        transition: transitionCycle[i % transitionCycle.length],
        subtitle: narrationSubtitle.substring(0, 140),
        theme,
        seed: Math.floor(Math.random() * 2147483647)
      });
    }

    if (scenes.length === 0) {
      // Create single comprehensive scene if parsing was minimal
      scenes.push({
        id: `scene_1_${Date.now()}`,
        title: 'Act I — Cinematic Genesis',
        prompt: `Cinematic photorealistic shot: ${raw.substring(0, 240)}`,
        cameraMotion: 'zoom_in',
        duration: 4.0,
        transition: 'fade',
        subtitle: raw.substring(0, 120),
        theme: 'cyberpunk',
        seed: 101
      });
    }

    return {
      title: detectedTitle,
      genre: detectedGenre,
      logline: raw.substring(0, 180).replace(/\n/g, ' '),
      scenes
    };
  }

  /**
   * One-Click Generate Video from Script:
   * 1. Creates ShortMovieProject with parsed or provided scenes
   * 2. (Optional) Synthesizes speech voiceover per scene
   * 3. Compiles seamless master video with transitions and narrative soundtrack
   */
  async generateVideoFromScript(params: {
    title: string;
    genre: string;
    logline?: string;
    aspectRatio?: '16:9' | '2.39:1' | '9:16' | '1:1';
    soundtrack?: 'cyberpunk_synth' | 'cosmic_ambience' | 'epic_orchestral' | 'dark_ambient' | 'none';
    scenes: MovieScene[];
    includeVoiceover?: boolean;
    voice?: string;
  }): Promise<ShortMovieProject> {
    const { title, genre, logline, aspectRatio = '16:9', soundtrack = 'cyberpunk_synth', scenes, includeVoiceover = true, voice = 'Daniel' } = params;

    if (!scenes || scenes.length === 0) {
      throw new Error('Cannot generate video from script without at least 1 scene.');
    }

    // If voiceover is enabled, generate speech audio file for any scene that has subtitles
    if (includeVoiceover) {
      console.log(`[VideoEditorService] Synthesizing scene voiceovers using '${voice}' narrator...`);
      for (const scene of scenes) {
        if (scene.subtitle && scene.subtitle.trim().length > 3) {
          try {
            const speech = await this.synthesizeSpeech({
              text: scene.subtitle,
              voice,
              rate: 160
            });
            // Update scene duration if speech is longer than current duration
            if (speech.duration > scene.duration) {
              scene.duration = Math.min(8.0, Math.ceil(speech.duration + 0.5));
            }
          } catch (err: any) {
            console.warn(`[VideoEditorService] Voiceover generation warning for scene ${scene.id}:`, err.message);
          }
        }
      }
    }

    // Create and save project in ShortMovieService
    const project = this.shortMovieService.saveProject({
      id: `script_movie_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      title,
      genre,
      logline: logline || `Script-to-Video production: ${title}`,
      aspectRatio,
      fps: 24,
      soundtrack,
      scenes
    });

    console.log(`[VideoEditorService] Compiling script-generated movie: '${project.title}' (${project.scenes.length} scenes)`);
    // Compile synchronously to return the finished project with compiledVideoUrl
    return await this.shortMovieService.compileMovie(project);
  }

  private extractTitle(text: string): string | null {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (line.toLowerCase().startsWith('title:')) {
        return line.replace(/^title:\s*/i, '').trim();
      }
      if (line.startsWith('# ')) {
        return line.replace(/^#\s*/, '').trim();
      }
    }
    return null;
  }

  private detectGenre(text: string): string {
    const lower = text.toLowerCase();
    if (lower.includes('samurai') || lower.includes('katana') || lower.includes('ronin') || lower.includes('sword') || lower.includes('combat')) {
      return 'Samurai Action Combat';
    }
    if (lower.includes('drift') || lower.includes('racing') || lower.includes('hypercar') || lower.includes('gt-r') || lower.includes('expressway')) {
      return 'High-Octane Street Racing';
    }
    if (lower.includes('heist') || lower.includes('bunker') || lower.includes('tactical') || lower.includes('stealth') || lower.includes('infiltrat')) {
      return 'Tactical Action Heist';
    }
    if (lower.includes('cyber') || lower.includes('neon') || lower.includes('matrix') || lower.includes('ai') || lower.includes('hacker')) {
      return 'Cyberpunk Sci-Fi';
    }
    if (lower.includes('space') || lower.includes('alien') || lower.includes('galaxy') || lower.includes('orbit') || lower.includes('starship') || lower.includes('titan')) {
      return 'Cosmic Hard Sci-Fi';
    }
    if (lower.includes('knight') || lower.includes('siege') || lower.includes('viking') || lower.includes('valhalla') || lower.includes('magic') || lower.includes('temple')) {
      return 'Epic Historical Combat';
    }
    if (lower.includes('detective') || lower.includes('crime') || lower.includes('noir') || lower.includes('speakeasy') || lower.includes('shadow')) {
      return 'Neo-Noir Thriller';
    }
    if (lower.includes('chase') || lower.includes('pursuit') || lower.includes('action')) {
      return 'Kinetic Action Thriller';
    }
    return 'Cinematic Drama';
  }

  /**
   * Ravn Cinema Studio Pro Master Export Engine:
   * Combines frame-accurate trim, speed retiming, Hollywood color grading, LUTs, and audio mixing into a master broadcast MP4.
   */
  async exportMaster(opts: ExportMasterOptions): Promise<{ outputVideoUrl: string; outputVideoPath: string; duration: number; filename: string }> {
    const { videoPath } = opts;
    if (!fs.existsSync(videoPath)) {
      throw new Error(`Video file not found at: ${videoPath}`);
    }

    const probe = await this.probeMedia(videoPath);
    const speed = Math.max(0.25, Math.min(4.0, opts.speed || 1.0));
    const start = typeof opts.startTime === 'number' && !isNaN(opts.startTime) ? Math.max(0, opts.startTime) : 0;
    const end = typeof opts.endTime === 'number' && !isNaN(opts.endTime) && opts.endTime > start ? opts.endTime : probe.duration;
    const rawTrimDur = Math.max(0.2, end - start);
    const targetDuration = rawTrimDur / speed;

    const outputFilename = `master_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.mp4`;
    const outputPath = path.join(this.editsDir, outputFilename);

    // 1. Build video filter chain
    const vfList: string[] = [];

    // Speed / PTS adjustment
    if (speed !== 1.0) {
      vfList.push(`setpts=${(1 / speed).toFixed(4)}*PTS`);
    }

    // Color grading primaries
    const b = Math.max(-0.5, Math.min(0.5, opts.brightness || 0));
    const c = Math.max(0.5, Math.min(2.0, opts.contrast !== undefined ? opts.contrast : 1.0));
    const s = Math.max(0.0, Math.min(2.5, opts.saturation !== undefined ? opts.saturation : 1.0));
    if (b !== 0 || c !== 1.0 || s !== 1.0) {
      vfList.push(`eq=brightness=${b.toFixed(2)}:contrast=${c.toFixed(2)}:saturation=${s.toFixed(2)}`);
    }

    // Temperature (warm/cool)
    const temp = Math.max(-1.0, Math.min(1.0, opts.temperature || 0));
    if (temp !== 0) {
      vfList.push(`colorbalance=rs=${(temp * 0.18).toFixed(2)}:bs=${(-temp * 0.18).toFixed(2)}`);
    }

    // Cinematic LUT Presets
    const lut = opts.lut || 'none';
    if (lut === 'teal_orange') {
      vfList.push(`colorbalance=rs=0.14:gs=0.02:bs=-0.08:rh=-0.08:gh=0.03:bh=0.18`);
    } else if (lut === 'kodak_film') {
      vfList.push(`colorbalance=rs=0.08:gs=0.04:bs=-0.04,eq=contrast=1.08:saturation=1.12`);
    } else if (lut === 'bleach_bypass') {
      vfList.push(`eq=contrast=1.35:saturation=0.55,colorbalance=gs=0.06`);
    } else if (lut === 'cyberpunk') {
      vfList.push(`colorbalance=rs=0.14:bs=0.22:gh=-0.04,eq=contrast=1.20:saturation=1.40`);
    } else if (lut === 'noir') {
      vfList.push(`eq=contrast=1.38:saturation=0.0`);
    }

    // Vignette
    if (opts.vignette) {
      vfList.push('vignette=PI/4');
    }

    // Flip horizontal
    if (opts.flipHorizontal) {
      vfList.push('hflip');
    }

    // Resolution scale
    if (opts.resolution === '720p') {
      vfList.push('scale=-2:720');
    } else if (opts.resolution === '1080p') {
      vfList.push('scale=-2:1080');
    }

    // Security Watermark badge preparation (Pillow PNG + ffmpeg overlay)
    let watermarkBadgePath: string | null = null;
    let overlayPos = 'W-w-28:20'; // Default: top-right on top of video
    if (opts.watermarkText && opts.watermarkText.trim()) {
      try {
        watermarkBadgePath = await this.generateWatermarkBadge(
          opts.watermarkText,
          opts.watermarkOpacity ?? 0.85
        );
        if (opts.watermarkPosition === 'top-left') {
          overlayPos = '24:20';
        } else if (opts.watermarkPosition === 'top-right') {
          overlayPos = 'W-w-28:20';
        } else if (opts.watermarkPosition === 'bottom-left') {
          overlayPos = '24:H-h-24';
        } else if (opts.watermarkPosition === 'bottom-right') {
          overlayPos = 'W-w-28:H-h-24';
        } else if (opts.watermarkPosition === 'center') {
          overlayPos = '(W-w)/2:(H-h)/2';
        }
      } catch (err: any) {
        console.warn('[VideoEditorService] Watermark badge generation warning:', err.message);
      }
    }

    // Format vf string
    const baseVf = vfList.length > 0 ? vfList.join(',') : 'null';

    // 2. Build Multi-Track Audio handling (Track V1 sync audio, Track A2 voiceover, Track A3 SFX, Track A4 BGM)
    const videoVol = typeof opts.videoVolume === 'number' ? Math.max(0, opts.videoVolume) : 1.0;
    const audioInputs: Array<{ path: string; volume: number; label: string }> = [];

    // Check optional voiceover audio
    if (opts.audioPath && fs.existsSync(opts.audioPath)) {
      const aVol = typeof opts.audioVolume === 'number' ? Math.max(0, opts.audioVolume) : 1.0;
      if (aVol > 0.02) {
        audioInputs.push({ path: opts.audioPath, volume: aVol, label: 'vo' });
      }
    }

    // Check optional sound effects (SFX)
    if (opts.sfxPath && fs.existsSync(opts.sfxPath)) {
      const sfxVol = typeof opts.sfxVolume === 'number' ? Math.max(0, opts.sfxVolume) : 1.0;
      if (sfxVol > 0.02) {
        audioInputs.push({ path: opts.sfxPath, volume: sfxVol, label: 'sfx' });
      }
    }

    // Check optional BGM soundtrack
    if (opts.bgmPath && fs.existsSync(opts.bgmPath)) {
      const bgmVol = typeof opts.bgmVolume === 'number' ? Math.max(0, opts.bgmVolume) : 1.0;
      if (bgmVol > 0.02) {
        audioInputs.push({ path: opts.bgmPath, volume: bgmVol, label: 'bgm' });
      }
    }

    // Build atempo chain for video speed change
    let atempoStr = '';
    if (speed !== 1.0) {
      if (speed <= 2.0 && speed >= 0.5) {
        atempoStr = `atempo=${speed.toFixed(3)}`;
      } else if (speed === 4.0) {
        atempoStr = 'atempo=2.0,atempo=2.0';
      } else if (speed === 0.25) {
        atempoStr = 'atempo=0.5,atempo=0.5';
      } else {
        atempoStr = `atempo=${speed.toFixed(3)}`;
      }
    }

    const trimArgs = `-ss ${start.toFixed(3)} -to ${end.toFixed(3)}`;
    const hasSyncAudio = probe.hasAudio && videoVol > 0.02;

    let nextInputIdx = 1;
    const inputArgs: string[] = [`${trimArgs} -i "${videoPath}"`];
    let wmInputIdx = -1;

    if (watermarkBadgePath && fs.existsSync(watermarkBadgePath)) {
      wmInputIdx = nextInputIdx++;
      inputArgs.push(`-i "${watermarkBadgePath}"`);
    }

    // Video filter chain with optional overlay
    let videoFilterComplex = '';
    if (wmInputIdx !== -1) {
      videoFilterComplex = `[0:v]${baseVf}[vbase];[vbase][${wmInputIdx}:v]overlay=${overlayPos}[vout]`;
    } else {
      videoFilterComplex = `[0:v]${baseVf}[vout]`;
    }

    let cmd: string;

    if (!hasSyncAudio && audioInputs.length === 0) {
      // No audio at all
      cmd = `ffmpeg -y ${inputArgs.join(' ')} -filter_complex "${videoFilterComplex}" -map "[vout]" -an -c:v libx264 -pix_fmt yuv420p -preset fast -movflags +faststart "${outputPath}"`;
    } else {
      // One or more audio tracks to mix
      const audioFilterParts: string[] = [];
      const mixInputs: string[] = [];

      // Track 1: Original video sync audio
      if (hasSyncAudio) {
        let vAudioFilters = atempoStr ? `${atempoStr},volume=${videoVol.toFixed(2)}` : `volume=${videoVol.toFixed(2)}`;
        audioFilterParts.push(`[0:a]${vAudioFilters}[v_sync_a]`);
        mixInputs.push('[v_sync_a]');
      }

      // Additional audio tracks (voiceover, SFX, BGM)
      for (const aud of audioInputs) {
        const audIdx = nextInputIdx++;
        inputArgs.push(`-i "${aud.path}"`);
        audioFilterParts.push(`[${audIdx}:a]volume=${aud.volume.toFixed(2)}[${aud.label}_a]`);
        mixInputs.push(`[${aud.label}_a]`);
      }

      let audioMixStr = '';
      if (mixInputs.length === 1) {
        audioMixStr = `${mixInputs[0]}anull[aout]`;
      } else {
        audioMixStr = `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first[aout]`;
      }

      const fullFilterComplex = `${videoFilterComplex};${audioFilterParts.join(';')};${audioMixStr}`;
      cmd = `ffmpeg -y ${inputArgs.join(' ')} -filter_complex "${fullFilterComplex}" -map "[vout]" -map "[aout]" -c:v libx264 -pix_fmt yuv420p -preset fast -c:a aac -b:a 192k -shortest -movflags +faststart "${outputPath}"`;
    }

    console.log(`[VideoEditorService] Exporting Master: speed=${speed}x, lut=${lut}, dur=${targetDuration.toFixed(1)}s, watermark=${Boolean(watermarkBadgePath)} -> ${outputPath}`);
    try {
      await execAsync(cmd);
    } finally {
      if (watermarkBadgePath && fs.existsSync(watermarkBadgePath)) {
        try { fs.unlinkSync(watermarkBadgePath); } catch {}
      }
    }

    const outProbe = await this.probeMedia(outputPath);
    return {
      outputVideoPath: outputPath,
      outputVideoUrl: `/api/editor/video/${outputFilename}`,
      duration: outProbe.duration || targetDuration,
      filename: outputFilename
    };
  }

  /**
   * Generates a high-resolution transparent PNG watermark badge with the Ravn Kine logo via Python Pillow.
   * Avoids libfreetype ffmpeg drawtext filter dependency and embeds brand logo.
   */
  private async generateWatermarkBadge(text: string, opacity: number = 0.85): Promise<string> {
    const badgePath = path.join(this.editsDir, `wm_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.png`);
    const safeText = (text || 'CONFIDENTIAL // RAVN KINE PRO').replace(/["\\]/g, ' ').substring(0, 80);
    const op = Math.max(0.1, Math.min(1.0, opacity));
    const logoCandidate = path.resolve(process.cwd(), 'frontend/public/logo.png');

    const pyScript = `import os
from PIL import Image, ImageDraw, ImageFont

logo_path = "${logoCandidate}"
text = "${safeText}"
opacity = ${op.toFixed(2)}

char_w = 9
pad_x = 14
logo_size = 22
text_w = len(text) * char_w
has_logo = os.path.exists(logo_path)
w = (logo_size + 8 if has_logo else 0) + text_w + pad_x * 2 + 10
h = 36

img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

alpha_box = int(210 * opacity)
alpha_border = int(240 * opacity)
alpha_text = int(255 * opacity)

draw.rounded_rectangle([(0, 0), (w - 1, h - 1)], radius=6, fill=(10, 14, 23, alpha_box), outline=(245, 158, 11, alpha_border), width=1)

cur_x = pad_x
if has_logo:
    logo = Image.open(logo_path).convert("RGBA")
    logo = logo.resize((logo_size, logo_size), Image.Resampling.LANCZOS)
    r, g, b, a = logo.split()
    a = a.point(lambda p: int(p * opacity))
    logo.putalpha(a)
    img.paste(logo, (cur_x, (h - logo_size) // 2), logo)
    cur_x += logo_size + 8
else:
    draw.ellipse([(cur_x, h // 2 - 4), (cur_x + 8, h // 2 + 4)], fill=(239, 68, 68, alpha_text))
    cur_x += 16

font = ImageFont.load_default()
draw.text((cur_x, 11), text, fill=(255, 255, 255, alpha_text), font=font)
img.save("${badgePath}", "PNG")
`;

    const tempPy = path.join(this.editsDir, `badge_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.py`);
    fs.writeFileSync(tempPy, pyScript, 'utf8');
    try {
      await execAsync(`python3 "${tempPy}"`);
    } finally {
      try { fs.unlinkSync(tempPy); } catch {}
    }
    return badgePath;
  }
}
