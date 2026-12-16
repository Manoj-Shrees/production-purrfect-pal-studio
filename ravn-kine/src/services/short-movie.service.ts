import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Server as SocketIOServer } from 'socket.io';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface MovieScene {
  id: string;
  title: string;
  prompt: string;
  cameraMotion: 'fpv_rush' | 'orbit' | 'zoom_in' | 'pan_left' | 'pan_right' | 'tilt_up' | 'static';
  duration: number; // in seconds (2.0 to 8.0)
  transition: 'fade' | 'fadeblack' | 'wipeleft' | 'wiperight' | 'radial' | 'cut';
  transitionDuration?: number;
  subtitle?: string; // narrative voiceover or subtitle text
  theme?: string; // canyon, cyberpunk, mountain, space, raven
  seed?: number;
}

export interface ShortMovieProject {
  id: string;
  title: string;
  logline: string;
  genre: string;
  aspectRatio: '16:9' | '2.39:1' | '9:16' | '1:1';
  resolution?: { width: number; height: number };
  fps: number;
  soundtrack: 'cyberpunk_synth' | 'cosmic_ambience' | 'epic_orchestral' | 'dark_ambient' | 'none';
  scenes: MovieScene[];
  status: 'draft' | 'compiling' | 'completed' | 'failed';
  progressPercent: number;
  currentStage: string;
  compiledVideoPath?: string;
  compiledVideoUrl?: string;
  totalDurationSeconds?: number;
  createdAt: string;
  updatedAt: string;
  error?: string;
}

export class ShortMovieService {
  private projects: Map<string, ShortMovieProject> = new Map();
  private moviesDir: string;
  private projectsFilePath: string;
  private io?: SocketIOServer;

  constructor(private storageDir: string) {
    this.moviesDir = path.join(this.storageDir, 'movies');
    this.projectsFilePath = path.join(this.moviesDir, 'projects.json');
    if (!fs.existsSync(this.moviesDir)) {
      fs.mkdirSync(this.moviesDir, { recursive: true });
    }
    this.loadProjects();
  }

  setSocketIO(io: SocketIOServer) {
    this.io = io;
  }

  private loadProjects() {
    try {
      if (fs.existsSync(this.projectsFilePath)) {
        const raw = fs.readFileSync(this.projectsFilePath, 'utf8');
        const list = JSON.parse(raw) as ShortMovieProject[];
        for (const p of list) {
          // If a movie was in the middle of compiling when the server stopped, reset to draft
          if (p.status === 'compiling') {
            p.status = 'draft';
            p.currentStage = 'Ready to compile';
            p.progressPercent = 0;
          }
          this.projects.set(p.id, p);
        }
        console.log(`[ShortMovieService] Restored ${this.projects.size} short movie projects.`);
      } else {
        // Initialize default templates
        this.seedDefaultTemplates();
      }
    } catch (err: any) {
      console.warn('[ShortMovieService] Could not load projects file:', err.message);
      this.seedDefaultTemplates();
    }
  }

  private seedDefaultTemplates() {
    const templates = this.getTemplates();
    for (const t of templates) {
      this.projects.set(t.id, t);
    }
    this.saveProjects();
  }

  private saveProjects() {
    try {
      const arr = Array.from(this.projects.values());
      fs.writeFileSync(this.projectsFilePath, JSON.stringify(arr, null, 2), 'utf8');
    } catch (err: any) {
      console.warn('[ShortMovieService] Could not save projects:', err.message);
    }
  }

  public getTemplates(): ShortMovieProject[] {
    return [
      {
        id: 'movie_cyberpunk_syndicate',
        title: 'NEON REQUIEM: THE CYBERNETIC DESCENT',
        logline: 'In the high-altitude acid clouds of Neo-Veridia, a rogue operative infiltrates an obsidian skyscraper to liberate an awakened artificial intelligence.',
        genre: 'Cyberpunk Sci-Fi',
        aspectRatio: '2.39:1',
        resolution: { width: 1024, height: 428 },
        fps: 24,
        soundtrack: 'cyberpunk_synth',
        status: 'draft',
        progressPercent: 0,
        currentStage: 'Ready to compile',
        totalDurationSeconds: 96.0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        scenes: [
          {
            id: 'scene-1',
            title: 'Act I — The Outer Spire Approach',
            prompt: 'Cinematic FPV drone dive through dense rain and towering holographic neon skyscrapers in a futuristic cyberpunk metropolis at twilight',
            cameraMotion: 'fpv_rush',
            duration: 32.0,
            transition: 'fade',
            subtitle: 'Neo-Veridia, Sector 9. The rain never washes the neon away.',
            theme: 'cyberpunk',
            seed: 101
          },
          {
            id: 'scene-2',
            title: 'Act II — The Crystalline Server Core',
            prompt: 'Slow dramatic push-in shot into a colossal glowing bioluminescent underground data cavern with liquid neon waterfalls and neural conduits',
            cameraMotion: 'zoom_in',
            duration: 32.0,
            transition: 'fadeblack',
            subtitle: 'Beneath the bedrock, the core pulse echoed like an artificial heartbeat.',
            theme: 'canyon',
            seed: 202
          },
          {
            id: 'scene-3',
            title: 'Act III — The Raven Ascendance',
            prompt: 'An obsidian cybernetic raven with luminous cyan wings spreading its plumage and ascending into the dark starry sky above the rain',
            cameraMotion: 'orbit',
            duration: 32.0,
            transition: 'cut',
            subtitle: 'Liberation is not given. It is taken on wings of light.',
            theme: 'raven',
            seed: 303
          }
        ]
      },
      {
        id: 'movie_deep_space_odyssey',
        title: 'SINGULARITY: BEYOND THE EVENT HORIZON',
        logline: 'An unmanned deep space probe traverses the edge of an ethereal purple nebula before falling through a quantum gravitational rift.',
        genre: 'Cosmic Hard Sci-Fi',
        aspectRatio: '16:9',
        resolution: { width: 960, height: 540 },
        fps: 24,
        soundtrack: 'cosmic_ambience',
        status: 'draft',
        progressPercent: 0,
        currentStage: 'Ready to compile',
        totalDurationSeconds: 96.0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        scenes: [
          {
            id: 'scene-1',
            title: 'Act I — The Starlight Drift',
            prompt: 'Expansive slow tracking shot across a deep space nebula with interstellar gas clouds, sapphire stars, and cosmic dust ribbons',
            cameraMotion: 'pan_right',
            duration: 32.0,
            transition: 'fade',
            subtitle: 'Deep Space Sector 88. 400 light years beyond human knowledge.',
            theme: 'space',
            seed: 404
          },
          {
            id: 'scene-2',
            title: 'Act II — The Gravitational Anomaly',
            prompt: 'Continuous orbital arc around a swirling cosmic singularity with gravitational lensing distortion and luminous accretion rings',
            cameraMotion: 'orbit',
            duration: 32.0,
            transition: 'radial',
            subtitle: 'Physics broke down at the boundary. Time ceased to flow forward.',
            theme: 'space',
            seed: 505
          },
          {
            id: 'scene-3',
            title: 'Act III — Into the Transcendent Void',
            prompt: 'High speed camera acceleration rushing into the vibrant white event horizon with kaleidoscopic quantum light streaks',
            cameraMotion: 'fpv_rush',
            duration: 32.0,
            transition: 'cut',
            subtitle: 'We did not perish in the dark. We became the dawn.',
            theme: 'space',
            seed: 606
          }
        ]
      },
      {
        id: 'movie_bioluminescent_sanctuary',
        title: 'THE LIVING CANYON: SANCTUARY OF ETERNITY',
        logline: 'Explorers descend into a secret canyon sanctuary where the river flows with liquid luminescence and ancient guardians sleep.',
        genre: 'Ethereal Fantasy',
        aspectRatio: '16:9',
        resolution: { width: 960, height: 540 },
        fps: 24,
        soundtrack: 'epic_orchestral',
        status: 'draft',
        progressPercent: 0,
        currentStage: 'Ready to compile',
        totalDurationSeconds: 96.0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        scenes: [
          {
            id: 'scene-1',
            title: 'Act I — The Emerald Gorge',
            prompt: 'Sweeping aerial shot gliding down between majestic mossy canyon walls with crystalline river waterfalls catching the morning sun',
            cameraMotion: 'tilt_up',
            duration: 32.0,
            transition: 'fade',
            subtitle: 'Hidden from modern eyes, the sanctuary waited ten thousand years.',
            theme: 'mountain',
            seed: 707
          },
          {
            id: 'scene-2',
            title: 'Act II — The Flora of Light',
            prompt: 'Low angle push-in shot through glowing bioluminescent flowers and cascading waterfalls illuminating midnight cavern walls',
            cameraMotion: 'zoom_in',
            duration: 32.0,
            transition: 'fadeblack',
            subtitle: 'Every petal carried memory. Every drop of water sang of old earth.',
            theme: 'canyon',
            seed: 808
          },
          {
            id: 'scene-3',
            title: 'Act III — The Ancient Gate',
            prompt: 'Majestic slow horizontal pan across a titanic ancient stone temple gateway carved directly into the living granite mountain cliff',
            cameraMotion: 'pan_left',
            duration: 32.0,
            transition: 'cut',
            subtitle: 'The gate was never locked. It simply waited for those who could see.',
            theme: 'canyon',
            seed: 909
          }
        ]
      }
    ];
  }

  public getAllProjects(): ShortMovieProject[] {
    return Array.from(this.projects.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  public getProject(id: string): ShortMovieProject | undefined {
    return this.projects.get(id);
  }

  public saveProject(data: Partial<ShortMovieProject>): ShortMovieProject {
    const id = data.id || `movie_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const existing = this.projects.get(id);

    const project: ShortMovieProject = {
      id,
      title: data.title || existing?.title || 'Untitled Short Movie',
      logline: data.logline || existing?.logline || 'A cinematic short film generated with Ravn Kine.',
      genre: data.genre || existing?.genre || 'Cinematic',
      aspectRatio: data.aspectRatio || existing?.aspectRatio || '16:9',
      resolution: data.resolution || existing?.resolution || { width: 960, height: 540 },
      fps: data.fps || existing?.fps || 24,
      soundtrack: data.soundtrack || existing?.soundtrack || 'cyberpunk_synth',
      scenes: data.scenes || existing?.scenes || [],
      status: existing?.status || 'draft',
      progressPercent: existing?.progressPercent || 0,
      currentStage: existing?.currentStage || 'Draft saved',
      compiledVideoPath: existing?.compiledVideoPath,
      compiledVideoUrl: existing?.compiledVideoUrl,
      totalDurationSeconds: data.scenes
        ? data.scenes.reduce((acc, s) => acc + Math.max(32.0, Number(s.duration) || 32.0), 0)
        : existing?.totalDurationSeconds || 96.0,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.projects.set(id, project);
    this.saveProjects();
    this.broadcastEvent('movie_updated', project);
    return project;
  }

  public deleteProject(id: string): boolean {
    const existing = this.projects.get(id);
    if (!existing) return false;

    // Physically purge compiled master and spec files from disk
    const targets = [
      existing.compiledVideoPath,
      path.join(this.storageDir, 'outputs', `${id}_master.mp4`),
      path.join(this.moviesDir, `${id}_spec.json`)
    ];

    for (const t of targets) {
      if (t && fs.existsSync(t)) {
        try { fs.unlinkSync(t); } catch {}
      }
    }

    this.projects.delete(id);
    this.saveProjects();
    this.broadcastEvent('movie_deleted', { id });
    return true;
  }

  public async compileMovie(projectOrId: ShortMovieProject | string): Promise<ShortMovieProject> {
    let project: ShortMovieProject;
    if (typeof projectOrId === 'string') {
      const found = this.projects.get(projectOrId);
      if (!found) {
        throw new Error(`Movie project '${projectOrId}' not found`);
      }
      project = found;
    } else {
      project = this.saveProject(projectOrId);
    }

    if (project.scenes.length === 0) {
      throw new Error('Cannot compile movie with 0 scenes. Please add at least 1 scene.');
    }

    project.status = 'compiling';
    project.progressPercent = 5;
    project.currentStage = 'Initializing neural synthesis pipeline...';
    project.error = undefined;
    this.saveProjects();
    this.broadcastEvent('movie_compile_started', project);

    let scriptPath = path.resolve(__dirname, '../scripts/compile_short_movie.py');
    if (!fs.existsSync(scriptPath)) {
      const srcFallback = path.resolve(__dirname, '../../src/scripts/compile_short_movie.py');
      if (fs.existsSync(srcFallback)) {
        scriptPath = srcFallback;
      }
    }
    const projectTmpPath = path.join(this.moviesDir, `${project.id}_spec.json`);
    const outputVideoFilename = `${project.id}_master.mp4`;
    const outputVideoPath = path.join(this.storageDir, 'outputs', outputVideoFilename);

    fs.writeFileSync(projectTmpPath, JSON.stringify(project, null, 2), 'utf8');

    const pythonBin = fs.existsSync('/opt/homebrew/bin/python3') ? '/opt/homebrew/bin/python3' : 'python3';
    const pyProcess = spawn(pythonBin, [
      scriptPath,
      '--project', projectTmpPath,
      '--out', outputVideoPath,
      '--storage', this.moviesDir
    ]);

    pyProcess.stdout.on('data', (data) => {
      const lines = data.toString().split('\n');
      for (const line of lines) {
        if (line.startsWith('PROGRESS:')) {
          try {
            const jsonStr = line.substring('PROGRESS:'.length).trim();
            const msg = JSON.parse(jsonStr);
            project.progressPercent = msg.percent;
            project.currentStage = msg.stage;
            this.broadcastEvent('movie_compile_progress', {
              movieId: project.id,
              percent: msg.percent,
              stage: msg.stage,
              sceneIndex: msg.sceneIndex,
              totalScenes: msg.totalScenes
            });
          } catch {}
        }
      }
    });

    pyProcess.stderr.on('data', (data) => {
      console.warn(`[ShortMovieCompiler stderr] ${data.toString()}`);
    });

    return new Promise((resolve, reject) => {
      pyProcess.on('close', (code) => {
        try {
          if (fs.existsSync(projectTmpPath)) {
            fs.unlinkSync(projectTmpPath);
          }
        } catch {}

        if (code === 0 && fs.existsSync(outputVideoPath)) {
          project.status = 'completed';
          project.progressPercent = 100;
          project.currentStage = 'Master Short Movie Compiled!';
          project.compiledVideoPath = outputVideoPath;
          project.compiledVideoUrl = `/api/movies/${project.id}/video`;
          project.updatedAt = new Date().toISOString();
          this.saveProjects();

          this.broadcastEvent('movie_compile_completed', {
            movieId: project.id,
            movie: project,
            videoUrl: project.compiledVideoUrl
          });

          console.log(`[ShortMovieService] Movie '${project.title}' compiled successfully -> ${outputVideoPath}`);
          resolve(project);
        } else {
          project.status = 'failed';
          project.error = `Movie compilation failed with exit code ${code}`;
          project.currentStage = 'Compilation failed';
          this.saveProjects();

          this.broadcastEvent('movie_compile_failed', {
            movieId: project.id,
            error: project.error
          });

          reject(new Error(project.error));
        }
      });
    });
  }

  private broadcastEvent(event: string, payload: any) {
    if (this.io) {
      this.io.emit(event, payload);
    }
  }
}
