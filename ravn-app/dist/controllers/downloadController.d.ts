import { Request, Response } from 'express';
export type DownloadProductKey = 'player' | 'dm' | 'remote';
export type ApplePlatformKey = 'macos' | 'ios' | 'visionos' | 'tvos';
export interface PlatformDownloadTarget {
    platform: ApplePlatformKey;
    label: string;
    shortLabel: string;
    route: string;
    distribution: 'direct-dmg' | 'app-store';
}
export interface ProductDownloadCatalogEntry {
    product: DownloadProductKey;
    name: string;
    bundleId: string;
    supportedPlatforms: ApplePlatformKey[];
    availabilitySummary: string;
    targets: PlatformDownloadTarget[];
}
export interface AppReleaseInfo {
    version: string;
    buildNumber: number;
    releaseDate: string;
    minMacOSVersion: string;
    downloadUrl: string;
    appleSiliconUrl: string;
    intelUrl: string;
    dmgUrl: string;
    fileSizeBytes: number;
    sha256: string;
    changelog: string[];
}
export declare class DownloadController {
    private static releaseInfo;
    /**
     * GET /api/v1/app/version
     * Returns latest version metadata and changelog for macOS auto-updater
     */
    static getVersionInfo(_req: Request, res: Response): void;
    private static isNewerVersion;
    /**
     * GET /api/v1/app/check-update?currentVersion=2.4.0
     */
    static checkUpdate(req: Request, res: Response): void;
    /**
     * Resolves candidate filesystem paths for public installer subdirectories across build & runtime layouts.
     */
    private static getPublicSubdirCandidates;
    private static getMacosDownloadsDir;
    private static getInstallerSearchDirs;
    static getProductMacosSubfolder(product: DownloadProductKey): string;
    static getProductMacosFolderUrl(product: DownloadProductKey): string;
    private static isAllowedInstallerExtension;
    private static isSafeSegment;
    private static isSafeInstallerFilename;
    private static parseSafeSubpath;
    private static getInstallerContentType;
    private static sendInstallerResponse;
    private static formatByteSize;
    private static escapeHtml;
    static listMacosDirectoryContents(relativeSegments?: string[]): {
        directories: Array<{
            name: string;
            fileCount: number;
            url: string;
        }>;
        files: Array<{
            name: string;
            folder: string;
            relativePath: string;
            sizeBytes: number;
            sizeFormatted: string;
            modifiedAt: string;
            url: string;
        }>;
    };
    static listMacosFolderEntries(relativeSegments?: string[]): Array<{
        name: string;
        folder: string;
        relativePath: string;
        sizeBytes: number;
        sizeFormatted: string;
        modifiedAt: string;
        url: string;
    }>;
    /**
     * Unified handler for GET /downloads/macos and GET /downloads/macos/*
     * Supports directory listings for /downloads/macos/, Ravn DM/, Ravn RP/, Ravn VP/ and direct DMG attachment streaming.
     */
    static handleMacosDownloadsRequest(req: Request, res: Response): void;
    /**
     * GET /downloads/macos/ (legacy wrapper kept for compatibility)
     */
    static listMacosFolder(req: Request, res: Response): void;
    /**
     * GET /downloads/macos/:filename (legacy wrapper kept for compatibility)
     */
    static serveMacosFolderFile(req: Request, res: Response): void;
    /**
     * GET /download/:filename?
     * GET /assets/macos/:filename?
     * Streams the requested DMG or archive with proper binary content headers, or redirects to GitHub Releases
     */
    static downloadFile(req: Request, res: Response): void;
    static findLocalProductInstaller(product: DownloadProductKey, candidateFilenames: string[]): {
        filePath: string;
        fileName: string;
        relativeUrl: string;
    } | null;
    private static readonly PRODUCT_DMG_CANDIDATES;
    private static appendStorePlatformHint;
    static getProductDmgDirectUrl(product: DownloadProductKey): string;
    static getCatalogData(): Record<DownloadProductKey, ProductDownloadCatalogEntry & {
        macosFolder: string;
        macosDirectUrl?: string;
    }>;
    /**
     * GET /api/v1/downloads/catalog
     * Returns exact platform availability and download routes for all live RAVN products.
     */
    static getPlatformCatalog(_req: Request, res: Response): void;
    static serveProductPlatform(product: DownloadProductKey, platform: ApplePlatformKey, res: Response): void;
    /**
     * GET /download/:product/:platform
     * Serves local macOS DMG installer if available for that product subfolder (Ravn DM / Ravn RP / Ravn VP),
     * or redirects to official Apple Store listing.
     * Strictly enforces platform availability (DM Turbo = macOS & iOS only; Player Pro & Remote Play = all 4 Apple platforms).
     */
    static downloadForPlatform(req: Request, res: Response): void;
}
