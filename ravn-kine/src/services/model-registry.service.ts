import { ModelManifest, ModelManifestSchema, ModelCapabilities } from '../models/model-manifest.js';
import fs from 'node:fs/promises';
import path from 'node:path';

export class ModelRegistryService {
  private registryFilePath: string;
  private models: Map<string, ModelManifest> = new Map();

  constructor(registryFilePath?: string) {
    this.registryFilePath = registryFilePath || path.resolve(process.cwd(), 'src/config/model-registry.json');
    this.loadRegistry();
  }

  async loadRegistry(): Promise<void> {
    try {
      const data = await fs.readFile(this.registryFilePath, 'utf-8');
      const list = JSON.parse(data);
      for (const item of list) {
        const parsed = ModelManifestSchema.parse(item);
        this.models.set(parsed.id, parsed);
      }
      console.log(`[ModelRegistry] Loaded ${this.models.size} models from registry.`);
    } catch (err: any) {
      console.error('[ModelRegistry] Failed to load registry:', err.message);
    }
  }

  async saveRegistry(): Promise<void> {
    const list = Array.from(this.models.values());
    await fs.writeFile(this.registryFilePath, JSON.stringify(list, null, 2), 'utf-8');
  }

  getAllModels(): ModelManifest[] {
    return Array.from(this.models.values());
  }

  getInstalledModels(): ModelManifest[] {
    return Array.from(this.models.values()).filter(m => m.installed);
  }

  getEnabledModels(): ModelManifest[] {
    return Array.from(this.models.values()).filter(m => m.enabled);
  }

  getModel(id: string): ModelManifest | undefined {
    return this.models.get(id);
  }

  getModelCapabilities(id: string): ModelCapabilities | undefined {
    const model = this.models.get(id);
    return model?.capabilities;
  }

  async enableModel(id: string): Promise<ModelManifest> {
    const model = this.models.get(id);
    if (!model) throw new Error(`Model not found: ${id}`);
    model.enabled = true;
    await this.saveRegistry();
    return model;
  }

  async disableModel(id: string): Promise<ModelManifest> {
    const model = this.models.get(id);
    if (!model) throw new Error(`Model not found: ${id}`);
    model.enabled = false;
    await this.saveRegistry();
    return model;
  }

  async registerModel(manifest: ModelManifest): Promise<ModelManifest> {
    const validated = ModelManifestSchema.parse(manifest);
    this.models.set(validated.id, validated);
    await this.saveRegistry();
    return validated;
  }
}
