import { VideoGenerationRequest, VideoGenerationProvider, GenerationStatus, GenerationResult } from '../providers/inference-provider.interface.js';
import { Server as SocketIOServer } from 'socket.io';
import path from 'node:path';
import fs from 'node:fs';

export interface QueueJob {
  id: string;
  request: VideoGenerationRequest;
  status: 'queued' | 'preparing' | 'loading_model' | 'denoising' | 'decoding_vae' | 'encoding_video' | 'completed' | 'failed' | 'cancelled';
  progressPercent: number;
  currentStep: number;
  totalSteps: number;
  currentStage: string;
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  result?: GenerationResult;
  error?: string;
  retryCount: number;
}

export class GenerationQueue {
  private jobs: Map<string, QueueJob> = new Map();
  private activeJobId: string | null = null;
  private maxRetries = 2;
  private isProcessing = false;
  private io?: SocketIOServer;
  private persistFilePath: string;

  constructor(
    private provider: VideoGenerationProvider,
    private storageDir: string
  ) {
    this.persistFilePath = path.join(this.storageDir, 'jobs.json');
    this.loadJobsFromDisk();
    setTimeout(() => this.processNext(), 1000);
  }

  private loadJobsFromDisk() {
    try {
      if (fs.existsSync(this.persistFilePath)) {
        const raw = fs.readFileSync(this.persistFilePath, 'utf8');
        const list = JSON.parse(raw) as QueueJob[];
        for (const item of list) {
          item.createdAt = new Date(item.createdAt);
          if (item.startedAt) item.startedAt = new Date(item.startedAt);
          if (item.completedAt) item.completedAt = new Date(item.completedAt);

          // If a job was in progress when server stopped, mark it failed / interrupted
          if (
            item.status === 'preparing' ||
            item.status === 'loading_model' ||
            item.status === 'denoising' ||
            item.status === 'decoding_vae' ||
            item.status === 'encoding_video'
          ) {
            item.status = 'failed';
            item.error = 'Job interrupted by server restart. You can retry it.';
            item.completedAt = new Date();
          }

          this.jobs.set(item.id, item);
        }
        console.log(`[GenerationQueue] Restored ${this.jobs.size} jobs from disk.`);
      }
    } catch (err: any) {
      console.warn('[GenerationQueue] Could not load persisted jobs:', err.message);
    }
  }

  private saveJobsToDisk() {
    try {
      const arr = Array.from(this.jobs.values());
      fs.writeFileSync(this.persistFilePath, JSON.stringify(arr, null, 2), 'utf8');
    } catch (err: any) {
      console.warn('[GenerationQueue] Could not save jobs to disk:', err.message);
    }
  }

  setSocketIO(io: SocketIOServer) {
    this.io = io;
  }

  enqueue(request: VideoGenerationRequest): QueueJob {
    const job: QueueJob = {
      id: request.jobId,
      request,
      status: 'queued',
      progressPercent: 4,
      currentStep: 0,
      totalSteps: request.steps,
      currentStage: 'Initializing DiT Pipeline & Conditioning',
      createdAt: new Date(),
      retryCount: 0
    };

    this.jobs.set(job.id, job);
    this.saveJobsToDisk();
    this.broadcastEvent('job_queued', job);
    this.processNext();
    return job;
  }

  getJob(id: string): QueueJob | undefined {
    return this.jobs.get(id);
  }

  getAllJobs(): QueueJob[] {
    return Array.from(this.jobs.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
    );
  }

  /**
   * Physically deletes all files associated with a job from storage and disk
   */
  public deleteJobFiles(id: string, job?: QueueJob): { deletedFiles: string[]; freedBytes: number } {
    const deletedFiles: string[] = [];
    let freedBytes = 0;
    const cleanId = id.replace(/\.[^/.]+$/, '');

    const checkAndUnlink = (filePath: string) => {
      try {
        if (filePath && fs.existsSync(filePath)) {
          const stat = fs.statSync(filePath);
          if (stat.isFile()) {
            freedBytes += stat.size;
            fs.unlinkSync(filePath);
            deletedFiles.push(path.basename(filePath));
          }
        }
      } catch (err: any) {
        console.warn(`[GenerationQueue] Could not delete file ${filePath}:`, err.message);
      }
    };

    // 1. Direct output video path from result
    if (job?.result?.outputVideoPath) {
      checkAndUnlink(job.result.outputVideoPath);
    }

    // 2. Reference image if stored in local storage
    if (job?.request?.referenceImagePath) {
      if (job.request.referenceImagePath.startsWith(this.storageDir)) {
        checkAndUnlink(job.request.referenceImagePath);
      }
    }

    // 3. Scan all relevant subdirectories in storageDir
    const subdirs = ['outputs', 'edits', 'audio', 'temp', 'tmp', 'inputs', 'movies'];
    for (const sub of subdirs) {
      const dirPath = path.join(this.storageDir, sub);
      if (fs.existsSync(dirPath)) {
        try {
          const entries = fs.readdirSync(dirPath);
          for (const entry of entries) {
            if (
              entry === `${cleanId}.mp4` ||
              entry === `${cleanId}.png` ||
              entry.startsWith(`${cleanId}.`) ||
              entry.startsWith(`${cleanId}_`) ||
              entry.startsWith(`temp_${cleanId}`) ||
              entry.includes(cleanId)
            ) {
              checkAndUnlink(path.join(dirPath, entry));
            }
          }
        } catch {}
      }
    }

    return { deletedFiles, freedBytes };
  }

  deleteJob(id: string): { success: boolean; freedBytes: number; deletedFiles: string[] } {
    const job = this.jobs.get(id);

    if (this.activeJobId === id) {
      this.cancelJob(id);
    }

    // Physically delete all associated files from disk
    const { deletedFiles, freedBytes } = this.deleteJobFiles(id, job);

    let success = false;
    if (job) {
      this.jobs.delete(id);
      this.saveJobsToDisk();
      this.broadcastEvent('job_deleted', { jobId: id, freedBytes, deletedFiles });
      success = true;
    } else if (deletedFiles.length > 0) {
      this.broadcastEvent('job_deleted', { jobId: id, freedBytes, deletedFiles });
      success = true;
    }

    console.log(`[GenerationQueue] Purged job ${id} from disk: freed ${(freedBytes / (1024 * 1024)).toFixed(2)} MB (${deletedFiles.length} file(s) removed)`);
    return { success, freedBytes, deletedFiles };
  }

  clearFinishedJobs(): { clearedCount: number; freedBytes: number; deletedFiles: string[] } {
    let clearedCount = 0;
    let totalFreedBytes = 0;
    const allDeletedFiles: string[] = [];

    for (const [id, job] of this.jobs.entries()) {
      if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
        const { deletedFiles, freedBytes } = this.deleteJobFiles(id, job);
        totalFreedBytes += freedBytes;
        allDeletedFiles.push(...deletedFiles);
        this.jobs.delete(id);
        clearedCount++;
      }
    }

    if (clearedCount > 0) {
      this.saveJobsToDisk();
      this.broadcastEvent('jobs_cleared', { count: clearedCount, freedBytes: totalFreedBytes });
    }

    console.log(`[GenerationQueue] Cleared ${clearedCount} finished jobs: freed ${(totalFreedBytes / (1024 * 1024)).toFixed(2)} MB (${allDeletedFiles.length} file(s) removed)`);
    return { clearedCount, freedBytes: totalFreedBytes, deletedFiles: allDeletedFiles };
  }

  async cancelJob(id: string): Promise<boolean> {
    const job = this.jobs.get(id);
    if (!job) {
      // Idempotent: job does not exist, so considered cancelled
      return true;
    }

    if (this.activeJobId === id) {
      await this.provider.cancel(id);
      this.activeJobId = null;
      this.isProcessing = false;
    }

    job.status = 'cancelled';
    job.currentStage = 'Cancelled by user';
    job.completedAt = new Date();
    this.saveJobsToDisk();
    this.broadcastEvent('job_cancelled', job);
    this.processNext();
    return true;
  }

  async retryJob(id: string): Promise<QueueJob | null> {
    const existing = this.getJob(id);
    if (!existing || (existing.status !== 'failed' && existing.status !== 'cancelled')) {
      return null;
    }

    existing.status = 'queued';
    existing.progressPercent = 4;
    existing.currentStep = 0;
    existing.currentStage = 'Retrying job';
    existing.error = undefined;
    existing.retryCount += 1;
    existing.createdAt = new Date();
    existing.completedAt = undefined;

    this.saveJobsToDisk();
    this.broadcastEvent('job_queued', existing);
    this.processNext();
    return existing;
  }

  private async processNext() {
    if (this.isProcessing || this.activeJobId) return;

    // Find next queued job
    const nextJob = Array.from(this.jobs.values()).find(j => j.status === 'queued');
    if (!nextJob) return;

    this.isProcessing = true;
    this.activeJobId = nextJob.id;
    nextJob.status = 'preparing';
    nextJob.startedAt = new Date();
    nextJob.progressPercent = Math.max(nextJob.progressPercent || 4, 8);
    nextJob.currentStage = 'Allocating Unified Memory & Latent Tensors';
    this.saveJobsToDisk();
    this.broadcastEvent('job_started', nextJob);

    try {
      await this.provider.generate(nextJob.request);

      // Poll provider status until completion or cancellation
      const pollInterval = setInterval(async () => {
        const job = this.jobs.get(nextJob.id);
        if (!job || this.activeJobId !== nextJob.id || job.status === 'cancelled') {
          clearInterval(pollInterval);
          return;
        }

        const status = await this.provider.getStatus(nextJob.id);
        job.status = status.status;
        job.progressPercent = Math.max(job.progressPercent || 4, status.progressPercent);
        job.currentStep = status.currentStep;
        job.totalSteps = status.totalSteps;
        job.currentStage = status.currentStage;

        this.broadcastEvent('job_progress', {
          jobId: nextJob.id,
          status: status.status,
          progressPercent: status.progressPercent,
          currentStep: status.currentStep,
          totalSteps: status.totalSteps,
          currentStage: status.currentStage
        });

        if (status.status === 'completed') {
          clearInterval(pollInterval);
          const result = await this.provider.getResult(nextJob.id);
          job.result = result;
          job.completedAt = new Date();
          this.broadcastEvent('job_completed', job);
          this.finalizeJob();
        } else if (status.status === 'failed') {
          clearInterval(pollInterval);
          job.error = status.error || 'Video generation failed';
          job.completedAt = new Date();
          this.broadcastEvent('job_failed', job);
          this.finalizeJob();
        } else if (status.status === 'cancelled') {
          clearInterval(pollInterval);
          this.finalizeJob();
        }
      }, 1000);

    } catch (err: any) {
      console.error('[GenerationQueue] Execution error:', err.message);
      nextJob.status = 'failed';
      nextJob.error = err.message;
      nextJob.completedAt = new Date();
      this.broadcastEvent('job_failed', nextJob);
      this.finalizeJob();
    }
  }

  private finalizeJob() {
    this.saveJobsToDisk();
    this.activeJobId = null;
    this.isProcessing = false;
    setTimeout(() => this.processNext(), 500);
  }

  private broadcastEvent(event: string, payload: any) {
    if (this.io) {
      this.io.emit(event, payload);
    }
  }
}
