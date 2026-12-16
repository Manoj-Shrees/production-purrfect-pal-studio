import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

export interface StorageCategoryStats {
  category: 'outputs' | 'edits' | 'audio' | 'movies' | 'inputs';
  count: number;
  totalSizeBytes: number;
  totalSizeFormatted: string;
}

export interface StorageAssetSummary {
  id: string;
  filename: string;
  title: string;
  type: 'generation' | 'edit_master' | 'audio' | 'movie' | 'reference_image';
  category: 'outputs' | 'edits' | 'audio' | 'movies' | 'inputs';
  sizeBytes: number;
  sizeFormatted: string;
  duration?: number;
  createdAt: string;
  url: string;
  downloadUrl: string;
}

export interface StorageOverview {
  totalSizeBytes: number;
  totalSizeFormatted: string;
  totalClipsCount: number;
  categories: StorageCategoryStats[];
  assets: StorageAssetSummary[];
  storagePath: string;
}

export interface EditorSavedProject {
  id: string;
  title: string;
  videoRef: string;
  duration: number;
  cuts: Array<{ start: number; end: number }>;
  splitPositions: number[];
  activePage: string;
  selectedLut: string;
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  vignette: number;
  speed: number;
  flipHorizontal: boolean;
  aspectRatio: string;
  audioTrackMutes: { a1: boolean; a2: boolean; a3: boolean };
  soundtrackId?: string;
  updatedAt: string;
  createdAt: string;
}

export class StorageService {
  private projectsFilePath: string;

  constructor(private storageBaseDir: string) {
    this.projectsFilePath = path.join(this.storageBaseDir, 'edits', 'editor_projects.json');
    this.ensureDirs();
  }

  private ensureDirs() {
    const dirs = ['outputs', 'edits', 'audio', 'movies', 'inputs', 'tmp'];
    for (const d of dirs) {
      const p = path.join(this.storageBaseDir, d);
      if (!fsSync.existsSync(p)) {
        fsSync.mkdirSync(p, { recursive: true });
      }
    }
  }

  private formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  }

  /**
   * Scans all storage directories and returns a unified analytics overview
   */
  async getStorageOverview(): Promise<StorageOverview> {
    const categories: Array<'outputs' | 'edits' | 'audio' | 'movies' | 'inputs'> = [
      'outputs',
      'edits',
      'audio',
      'movies',
      'inputs'
    ];

    const categoryStats: StorageCategoryStats[] = [];
    const assets: StorageAssetSummary[] = [];
    let grandTotalBytes = 0;

    for (const cat of categories) {
      const dirPath = path.join(this.storageBaseDir, cat);
      if (!fsSync.existsSync(dirPath)) {
        categoryStats.push({
          category: cat,
          count: 0,
          totalSizeBytes: 0,
          totalSizeFormatted: '0 B'
        });
        continue;
      }

      const files = await fs.readdir(dirPath);
      let catBytes = 0;
      let catCount = 0;

      for (const file of files) {
        if (file.startsWith('.') || file.endsWith('.json')) continue;
        const filePath = path.join(dirPath, file);
        try {
          const stat = await fs.stat(filePath);
          if (!stat.isFile()) continue;

          catBytes += stat.size;
          catCount++;

          const ext = path.extname(file).toLowerCase();
          let type: StorageAssetSummary['type'] = 'generation';
          let url = `/api/generations/${path.parse(file).name}/video`;
          let downloadUrl = url;

          if (cat === 'edits') {
            type = 'edit_master';
            url = `/api/editor/video/${file}`;
            downloadUrl = url;
          } else if (cat === 'audio') {
            type = 'audio';
            url = `/api/editor/audio/${file}`;
            downloadUrl = url;
          } else if (cat === 'movies') {
            type = 'movie';
            url = `/api/movies/${path.parse(file).name}/video`;
            downloadUrl = url;
          } else if (cat === 'inputs') {
            type = 'reference_image';
            url = `/api/assets/file/${file}`;
            downloadUrl = url;
          }

          assets.push({
            id: path.parse(file).name,
            filename: file,
            title: file.replace(/^(job_|sfx_|speech_|mux_|trim_|script_)/, '').replace(/\.[^/.]+$/, ''),
            type,
            category: cat,
            sizeBytes: stat.size,
            sizeFormatted: this.formatBytes(stat.size),
            createdAt: stat.mtime.toISOString(),
            url,
            downloadUrl
          });
        } catch {}
      }

      categoryStats.push({
        category: cat,
        count: catCount,
        totalSizeBytes: catBytes,
        totalSizeFormatted: this.formatBytes(catBytes)
      });
      grandTotalBytes += catBytes;
    }

    // Sort assets newest first
    assets.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return {
      totalSizeBytes: grandTotalBytes,
      totalSizeFormatted: this.formatBytes(grandTotalBytes),
      totalClipsCount: assets.length,
      categories: categoryStats,
      assets,
      storagePath: this.storageBaseDir
    };
  }

  /**
   * Batch deletes selected video and asset files from storage and queues
   */
  async batchDelete(jobIds: string[], filenames?: string[]): Promise<{ deletedCount: number; freedBytes: number; deletedFiles: string[] }> {
    let freedBytes = 0;
    let deletedCount = 0;
    const deletedFiles: string[] = [];

    const targets: string[] = [];
    const subdirs = ['outputs', 'edits', 'audio', 'movies', 'inputs', 'temp', 'tmp'];

    // Collect by Job ID
    if (Array.isArray(jobIds)) {
      for (const id of jobIds) {
        if (!id) continue;
        const baseName = id.replace(/\.[^/.]+$/, '');
        for (const sub of subdirs) {
          const dirPath = path.join(this.storageBaseDir, sub);
          if (fsSync.existsSync(dirPath)) {
            try {
              const entries = fsSync.readdirSync(dirPath);
              for (const entry of entries) {
                if (
                  entry === `${baseName}.mp4` ||
                  entry === `${baseName}.png` ||
                  entry.startsWith(`${baseName}.`) ||
                  entry.startsWith(`${baseName}_`) ||
                  entry.startsWith(`temp_${baseName}`)
                ) {
                  targets.push(path.join(dirPath, entry));
                }
              }
            } catch {}
          }
        }
      }
    }

    // Collect by direct filename
    if (Array.isArray(filenames)) {
      for (const fn of filenames) {
        if (!fn) continue;
        for (const sub of subdirs) {
          const cp = path.join(this.storageBaseDir, sub, fn);
          if (fsSync.existsSync(cp)) {
            targets.push(cp);
          }
        }
      }
    }

    // Delete unique file targets from actual location on disk
    const uniqueTargets = Array.from(new Set(targets));
    for (const filePath of uniqueTargets) {
      try {
        if (fsSync.existsSync(filePath)) {
          const stat = await fs.stat(filePath);
          if (stat.isFile()) {
            freedBytes += stat.size;
            await fs.unlink(filePath);
            deletedCount++;
            deletedFiles.push(path.basename(filePath));
          }
        }
      } catch (err: any) {
        console.warn(`[StorageService] Could not unlink ${filePath}:`, err.message);
      }
    }

    console.log(`[StorageService] Batch deleted ${deletedCount} files from disk: freed ${(freedBytes / (1024 * 1024)).toFixed(2)} MB`);
    return { deletedCount, freedBytes, deletedFiles };
  }

  /**
   * Batch downloads selected videos by packaging them into a temporary zip archive
   */
  async batchDownload(jobIds: string[]): Promise<{ archivePath: string; archiveFilename: string; fileCount: number; totalSizeBytes: number }> {
    if (!Array.isArray(jobIds) || jobIds.length === 0) {
      throw new Error('No job IDs or files selected for batch download.');
    }

    const filesToZip: string[] = [];
    const tmpDir = path.join(this.storageBaseDir, 'tmp');
    if (!fsSync.existsSync(tmpDir)) {
      fsSync.mkdirSync(tmpDir, { recursive: true });
    }

    for (const id of jobIds) {
      const baseName = id.replace(/\.[^/.]+$/, '');
      const candidates = [
        path.join(this.storageBaseDir, 'outputs', `${baseName}.mp4`),
        path.join(this.storageBaseDir, 'outputs', id),
        path.join(this.storageBaseDir, 'edits', `${baseName}.mp4`),
        path.join(this.storageBaseDir, 'edits', id),
        path.join(this.storageBaseDir, 'movies', `${baseName}.mp4`),
        path.join(this.storageBaseDir, 'movies', id)
      ];

      for (const cand of candidates) {
        if (fsSync.existsSync(cand) && !filesToZip.includes(cand)) {
          filesToZip.push(cand);
          break;
        }
      }
    }

    if (filesToZip.length === 0) {
      throw new Error('None of the selected video files could be located on disk.');
    }

    const archiveFilename = `ravn_kine_export_${Date.now()}_${filesToZip.length}_clips.zip`;
    const archivePath = path.join(tmpDir, archiveFilename);

    // Package using system zip for maximum speed
    const quotedFiles = filesToZip.map(f => `"${f}"`).join(' ');
    const zipCmd = `zip -j "${archivePath}" ${quotedFiles}`;

    await execAsync(zipCmd);

    const stat = await fs.stat(archivePath);

    return {
      archivePath,
      archiveFilename,
      fileCount: filesToZip.length,
      totalSizeBytes: stat.size
    };
  }

  /**
   * Editor Project State Persistence
   */
  async saveEditorProject(project: Partial<EditorSavedProject>): Promise<EditorSavedProject> {
    const projects = await this.getAllEditorProjects();
    const id = project.id || `proj_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const existingIndex = projects.findIndex(p => p.id === id);
    const now = new Date().toISOString();

    const fullProject: EditorSavedProject = {
      id,
      title: project.title || 'Untitled Cinematic Edit',
      videoRef: project.videoRef || '',
      duration: project.duration || 5.0,
      cuts: project.cuts || [],
      splitPositions: project.splitPositions || [],
      activePage: project.activePage || 'edit',
      selectedLut: project.selectedLut || 'none',
      brightness: project.brightness ?? 1.0,
      contrast: project.contrast ?? 1.0,
      saturation: project.saturation ?? 1.0,
      temperature: project.temperature ?? 0,
      vignette: project.vignette ?? 0,
      speed: project.speed ?? 1.0,
      flipHorizontal: !!project.flipHorizontal,
      aspectRatio: project.aspectRatio || '16:9',
      audioTrackMutes: project.audioTrackMutes || { a1: false, a2: false, a3: false },
      soundtrackId: project.soundtrackId,
      createdAt: existingIndex >= 0 ? projects[existingIndex].createdAt : now,
      updatedAt: now
    };

    if (existingIndex >= 0) {
      projects[existingIndex] = fullProject;
    } else {
      projects.unshift(fullProject);
    }

    await fs.writeFile(this.projectsFilePath, JSON.stringify(projects, null, 2), 'utf8');
    return fullProject;
  }

  async getAllEditorProjects(): Promise<EditorSavedProject[]> {
    try {
      if (!fsSync.existsSync(this.projectsFilePath)) return [];
      const raw = await fs.readFile(this.projectsFilePath, 'utf8');
      return JSON.parse(raw) as EditorSavedProject[];
    } catch {
      return [];
    }
  }

  async deleteEditorProject(id: string): Promise<boolean> {
    const projects = await this.getAllEditorProjects();
    const filtered = projects.filter(p => p.id !== id);
    if (filtered.length !== projects.length) {
      await fs.writeFile(this.projectsFilePath, JSON.stringify(filtered, null, 2), 'utf8');
      return true;
    }
    return false;
  }
}
