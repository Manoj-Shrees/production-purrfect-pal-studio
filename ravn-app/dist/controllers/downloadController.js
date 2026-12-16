import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { config } from '../config.js';
const PRODUCT_MACOS_SUBFOLDERS = {
    dm: 'Ravn DM',
    remote: 'Ravn RP',
    player: 'Ravn VP',
};
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export class DownloadController {
    static releaseInfo = {
        version: '2.5.0',
        buildNumber: 250,
        releaseDate: '2026-09-02',
        minMacOSVersion: '14.0',
        downloadUrl: '/downloads/macos/Ravn%20DM/Ravn-Universal.dmg',
        dmgUrl: '/downloads/macos/Ravn%20DM/Ravn-Universal.dmg',
        appleSiliconUrl: '/downloads/macos/Ravn%20DM/Ravn-AppleSilicon.dmg',
        intelUrl: '/downloads/macos/Ravn%20DM/Ravn-Intel.dmg',
        fileSizeBytes: 19184397,
        sha256: '4de6945257da33fcd0128a5669ec31f5c9f1c1831ba40b2f48dd5550a431828d',
        changelog: [
            '⚡️ Turbo 48-Stream Parallel Multi-Segment download engine with dual-probe fallback.',
            '✨ 16 Artisan Glassmorphic Themes & Custom Spectrum Palette Studio.',
            '🎧 9 Acoustic Soundscape Profiles with fluid dynamic waveform visualizer.',
            '🎬 Media Studio: FFmpeg GPU Transcoder, ProRes 422, Stem Splitter & Spatial 3D VR Converter.',
            '🔐 Ed25519 Asymmetric Cryptographic Licensing with Apple CryptoKit offline mathematical verification.',
            '📁 Smart Category Folder Routing & Eco-Battery aware throttling.',
            '📡 RSS Auto-download Feeds with RegEx smart pattern matching.'
        ],
    };
    /**
     * GET /api/v1/app/version
     * Returns latest version metadata and changelog for macOS auto-updater
     */
    static getVersionInfo(_req, res) {
        res.status(200).json({
            success: true,
            data: DownloadController.releaseInfo,
            release: DownloadController.releaseInfo,
        });
    }
    static isNewerVersion(latest, current) {
        const cleanLatest = (latest || '').replace(/^v/i, '').trim();
        const cleanCurrent = (current || '').replace(/^v/i, '').trim();
        const lParts = cleanLatest.split('.').map(p => parseInt(p, 10) || 0);
        const cParts = cleanCurrent.split('.').map(p => parseInt(p, 10) || 0);
        const maxLen = Math.max(lParts.length, cParts.length);
        for (let i = 0; i < maxLen; i++) {
            const l = lParts[i] ?? 0;
            const c = cParts[i] ?? 0;
            if (l > c)
                return true;
            if (l < c)
                return false;
        }
        return false;
    }
    /**
     * GET /api/v1/app/check-update?currentVersion=2.4.0
     */
    static checkUpdate(req, res) {
        const currentVersion = req.query.currentVersion || '2.5.0';
        const isUpdateAvailable = DownloadController.isNewerVersion(DownloadController.releaseInfo.version, currentVersion);
        res.status(200).json({
            success: true,
            updateAvailable: isUpdateAvailable,
            isUpdateAvailable: isUpdateAvailable,
            latestVersion: DownloadController.releaseInfo.version,
            currentVersion: currentVersion,
            releaseDate: DownloadController.releaseInfo.releaseDate,
            downloadUrl: DownloadController.releaseInfo.downloadUrl,
            changelog: DownloadController.releaseInfo.changelog,
            mandatory: false,
            release: {
                version: DownloadController.releaseInfo.version,
                buildNumber: DownloadController.releaseInfo.buildNumber,
                releaseDate: DownloadController.releaseInfo.releaseDate,
                minMacOSVersion: DownloadController.releaseInfo.minMacOSVersion,
                downloadUrl: DownloadController.releaseInfo.downloadUrl,
                dmgUrl: DownloadController.releaseInfo.dmgUrl,
                appleSiliconUrl: DownloadController.releaseInfo.appleSiliconUrl,
                intelUrl: DownloadController.releaseInfo.intelUrl,
                fileSizeBytes: DownloadController.releaseInfo.fileSizeBytes,
                sha256: DownloadController.releaseInfo.sha256,
                changelog: DownloadController.releaseInfo.changelog,
            }
        });
    }
    /**
     * Resolves candidate filesystem paths for public installer subdirectories across build & runtime layouts.
     */
    static getPublicSubdirCandidates(subpath) {
        return [
            path.resolve(__dirname, '../../public', subpath),
            path.resolve(__dirname, '../public', subpath),
            path.resolve(process.cwd(), 'public', subpath),
            path.resolve(process.cwd(), 'ravn-app/public', subpath),
            path.posix.join('/app/public', subpath),
        ];
    }
    static getMacosDownloadsDir() {
        for (const dir of DownloadController.getPublicSubdirCandidates('downloads/macos')) {
            try {
                if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
                    return dir;
                }
            }
            catch (_) { }
        }
        return null;
    }
    static getInstallerSearchDirs(includeExtensions = false) {
        return [
            ...DownloadController.getPublicSubdirCandidates('downloads/macos/Ravn DM'),
            ...DownloadController.getPublicSubdirCandidates('downloads/macos/Ravn RP'),
            ...DownloadController.getPublicSubdirCandidates('downloads/macos/Ravn VP'),
            ...DownloadController.getPublicSubdirCandidates('downloads/macos'),
            ...DownloadController.getPublicSubdirCandidates('assets/macos'),
            ...(includeExtensions ? DownloadController.getPublicSubdirCandidates('assets/extensions') : []),
            path.resolve(__dirname, '../../downloads'),
            path.resolve(__dirname, '../../public/downloads'),
        ];
    }
    static getProductMacosSubfolder(product) {
        return PRODUCT_MACOS_SUBFOLDERS[product];
    }
    static getProductMacosFolderUrl(product) {
        return `/downloads/macos/${encodeURIComponent(PRODUCT_MACOS_SUBFOLDERS[product])}/`;
    }
    static isAllowedInstallerExtension(fileName) {
        const lower = fileName.toLowerCase();
        return lower.endsWith('.dmg') || lower.endsWith('.pkg') || lower.endsWith('.zip');
    }
    static isSafeSegment(segment) {
        return (Boolean(segment) &&
            !segment.startsWith('.') &&
            segment !== '..' &&
            segment !== '.' &&
            !segment.includes('..') &&
            !segment.includes('\\') &&
            /^[A-Za-z0-9][A-Za-z0-9._ -]{0,180}$/.test(segment));
    }
    static isSafeInstallerFilename(fileName) {
        return DownloadController.isSafeSegment(fileName) && DownloadController.isAllowedInstallerExtension(fileName);
    }
    static parseSafeSubpath(rawSubpath) {
        const trimmed = String(rawSubpath || '').replace(/^\/+|\/+$/g, '');
        if (!trimmed)
            return [];
        const parts = trimmed.split('/');
        const decoded = [];
        for (const part of parts) {
            let piece = part;
            try {
                piece = decodeURIComponent(part);
            }
            catch (_) {
                return null;
            }
            if (!DownloadController.isSafeSegment(piece)) {
                return null;
            }
            decoded.push(piece);
        }
        return decoded;
    }
    static getInstallerContentType(fileName) {
        return fileName.toLowerCase().endsWith('.zip') ? 'application/zip' : 'application/x-apple-diskimage';
    }
    static sendInstallerResponse(res, fullPath, downloadName) {
        const safeName = DownloadController.isSafeInstallerFilename(path.basename(downloadName))
            ? path.basename(downloadName)
            : 'Ravn-Universal.dmg';
        const headers = {
            'Content-Type': DownloadController.getInstallerContentType(safeName),
            'Content-Disposition': `attachment; filename="${safeName}"`,
            'Cache-Control': 'public, max-age=86400',
        };
        if (typeof res.sendFile === 'function') {
            res.sendFile(fullPath, { headers });
            return;
        }
        for (const [k, v] of Object.entries(headers)) {
            res.setHeader(k, v);
        }
        res.status(200).send(fullPath);
    }
    static formatByteSize(bytes) {
        if (!Number.isFinite(bytes) || bytes < 1024)
            return `${bytes} B`;
        const units = ['KB', 'MB', 'GB', 'TB'];
        let val = bytes;
        let idx = -1;
        do {
            val /= 1024;
            idx++;
        } while (val >= 1024 && idx < units.length - 1);
        return `${val.toFixed(1)} ${units[idx]}`;
    }
    static escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
    static listMacosDirectoryContents(relativeSegments = []) {
        const rootDir = DownloadController.getMacosDownloadsDir();
        if (!rootDir)
            return { directories: [], files: [] };
        const targetDir = relativeSegments.length ? path.resolve(rootDir, ...relativeSegments) : rootDir;
        if (relativeSegments.length && !targetDir.startsWith(rootDir + path.sep)) {
            return { directories: [], files: [] };
        }
        const baseUrlPrefix = relativeSegments.length
            ? `/downloads/macos/${relativeSegments.map((s) => encodeURIComponent(s)).join('/')}`
            : '/downloads/macos';
        const directories = [];
        const files = [];
        const collectFilesRecursively = (dirPath, prefixSegments) => {
            let entries = [];
            try {
                entries = fs.readdirSync(dirPath).filter((n) => !n.startsWith('.')).sort((a, b) => a.localeCompare(b));
            }
            catch (_) {
                return;
            }
            for (const entryName of entries) {
                const fullEntry = path.join(dirPath, entryName);
                let stat;
                try {
                    stat = fs.statSync(fullEntry);
                }
                catch (_) {
                    continue;
                }
                if (stat.isDirectory()) {
                    collectFilesRecursively(fullEntry, [...prefixSegments, entryName]);
                }
                else if (stat.isFile() && DownloadController.isAllowedInstallerExtension(entryName)) {
                    const relParts = [...prefixSegments, entryName];
                    const encodedUrl = `/downloads/macos/${relParts.map((s) => encodeURIComponent(s)).join('/')}`;
                    files.push({
                        name: entryName,
                        folder: prefixSegments.length ? prefixSegments.join('/') : '/',
                        relativePath: relParts.join('/'),
                        sizeBytes: stat.size,
                        sizeFormatted: DownloadController.formatByteSize(stat.size),
                        modifiedAt: stat.mtime.toISOString(),
                        url: encodedUrl,
                    });
                }
            }
        };
        try {
            const topEntries = fs.readdirSync(targetDir).filter((n) => !n.startsWith('.')).sort((a, b) => a.localeCompare(b));
            for (const entryName of topEntries) {
                const fullEntry = path.join(targetDir, entryName);
                let stat;
                try {
                    stat = fs.statSync(fullEntry);
                }
                catch (_) {
                    continue;
                }
                if (stat.isDirectory()) {
                    let count = 0;
                    try {
                        count = fs
                            .readdirSync(fullEntry)
                            .filter((child) => {
                            if (child.startsWith('.') || !DownloadController.isAllowedInstallerExtension(child))
                                return false;
                            try {
                                return fs.statSync(path.join(fullEntry, child)).isFile();
                            }
                            catch (_) {
                                return false;
                            }
                        }).length;
                    }
                    catch (_) { }
                    directories.push({
                        name: entryName,
                        fileCount: count,
                        url: `${baseUrlPrefix}/${encodeURIComponent(entryName)}/`,
                    });
                    collectFilesRecursively(fullEntry, [...relativeSegments, entryName]);
                }
                else if (stat.isFile() && DownloadController.isAllowedInstallerExtension(entryName)) {
                    const relParts = [...relativeSegments, entryName];
                    files.push({
                        name: entryName,
                        folder: relativeSegments.length ? relativeSegments.join('/') : '/',
                        relativePath: relParts.join('/'),
                        sizeBytes: stat.size,
                        sizeFormatted: DownloadController.formatByteSize(stat.size),
                        modifiedAt: stat.mtime.toISOString(),
                        url: `/downloads/macos/${relParts.map((s) => encodeURIComponent(s)).join('/')}`,
                    });
                }
            }
        }
        catch (_) { }
        return { directories, files };
    }
    static listMacosFolderEntries(relativeSegments = []) {
        return DownloadController.listMacosDirectoryContents(relativeSegments).files;
    }
    /**
     * Unified handler for GET /downloads/macos and GET /downloads/macos/*
     * Supports directory listings for /downloads/macos/, Ravn DM/, Ravn RP/, Ravn VP/ and direct DMG attachment streaming.
     */
    static handleMacosDownloadsRequest(req, res) {
        const reqPath = String(req.path || '/downloads/macos/');
        const prefix = '/downloads/macos';
        const rawSuffix = reqPath.startsWith(prefix) ? reqPath.slice(prefix.length) : reqPath;
        const segments = DownloadController.parseSafeSubpath(rawSuffix);
        if (segments === null) {
            res.status(404).json({
                success: false,
                error: 'macOS installer not found in /downloads/macos/.',
                folder: '/downloads/macos/',
            });
            return;
        }
        const rootDir = DownloadController.getMacosDownloadsDir();
        if (!rootDir) {
            res.status(404).json({
                success: false,
                error: 'macOS download folder is not initialized.',
            });
            return;
        }
        const targetPath = segments.length ? path.resolve(rootDir, ...segments) : rootDir;
        if (segments.length && !targetPath.startsWith(rootDir + path.sep)) {
            res.status(403).json({ success: false, error: 'Invalid path.' });
            return;
        }
        let stat = null;
        try {
            if (fs.existsSync(targetPath)) {
                stat = fs.statSync(targetPath);
            }
        }
        catch (_) { }
        if (!stat) {
            if (segments.length === 2 && req.query?.format !== 'json') {
                const [folderSeg, fileSeg] = segments;
                let fallbackProduct = null;
                if (folderSeg === 'Ravn DM' && fileSeg === 'Ravn-Universal.dmg')
                    fallbackProduct = 'dm';
                else if (folderSeg === 'Ravn RP' && fileSeg === 'Ravn-RP-Universal.dmg')
                    fallbackProduct = 'remote';
                else if (folderSeg === 'Ravn VP' && fileSeg === 'Ravn-VP-Universal.dmg')
                    fallbackProduct = 'player';
                else if (folderSeg === 'Ravn RP' && fileSeg === 'Ravn-VP-Universal.dmg')
                    fallbackProduct = 'player';
                if (fallbackProduct) {
                    // Check alternate Ravn RP location if user dropped Ravn-VP-Universal.dmg there
                    if (fallbackProduct === 'player') {
                        const altVpPath = path.resolve(rootDir, 'Ravn RP', 'Ravn-VP-Universal.dmg');
                        try {
                            if (fs.existsSync(altVpPath) && fs.statSync(altVpPath).isFile()) {
                                DownloadController.sendInstallerResponse(res, altVpPath, 'Ravn-VP-Universal.dmg');
                                return;
                            }
                        }
                        catch (_) { }
                    }
                    DownloadController.serveProductPlatform(fallbackProduct, 'macos', res);
                    return;
                }
            }
            res.status(404).json({
                success: false,
                error: `Path not found inside /downloads/macos/.`,
                folder: '/downloads/macos/',
            });
            return;
        }
        if (stat.isDirectory()) {
            const canonicalFolderUrl = segments.length
                ? `/downloads/macos/${segments.map((s) => encodeURIComponent(s)).join('/')}/`
                : '/downloads/macos/';
            if (!reqPath.endsWith('/')) {
                res.redirect(301, canonicalFolderUrl);
                return;
            }
            const { directories, files } = DownloadController.listMacosDirectoryContents(segments);
            if (req.query?.format === 'json') {
                res.setHeader('Cache-Control', 'no-cache, must-revalidate');
                res.status(200).json({
                    success: true,
                    folder: canonicalFolderUrl,
                    directories,
                    count: files.length,
                    files,
                });
                return;
            }
            const esc = DownloadController.escapeHtml;
            const folderHints = {
                'Ravn DM': 'Download Manager Turbo (.dmg)',
                'Ravn RP': 'Remote Play (.dmg)',
                'Ravn VP': 'Video Player / Player Pro (.dmg)',
            };
            const parentRowHtml = segments.length
                ? `
          <tr>
            <td><a href="${esc(segments.length > 1 ? `/downloads/macos/${segments.slice(0, -1).map((s) => encodeURIComponent(s)).join('/')}/` : '/downloads/macos/')}" class="dmg-link">↑ Parent Directory</a></td>
            <td class="mono muted">Folder</td>
            <td class="mono muted">—</td>
            <td class="right muted">Browse</td>
          </tr>`
                : '';
            const dirRowsHtml = directories
                .map((dir) => {
                const hint = folderHints[dir.name] ? ` <span class="muted">(${esc(folderHints[dir.name])})</span>` : '';
                return `
          <tr>
            <td>
              <a href="${esc(dir.url)}" class="dmg-link">📁 ${esc(dir.name)}/</a>${hint}
            </td>
            <td class="mono">${dir.fileCount} ${dir.fileCount === 1 ? 'file' : 'files'}</td>
            <td class="mono muted">Folder</td>
            <td class="right">
              <a href="${esc(dir.url)}" class="dl-btn" style="background: rgba(255,255,255,0.12); color: #ffffff; border: 1px solid rgba(255,255,255,0.2);">Open Folder</a>
            </td>
          </tr>`;
            })
                .join('');
            const fileRowsHtml = files.length
                ? files
                    .map((file) => `
          <tr>
            <td>
              <a href="${esc(file.url)}" class="dmg-link">${esc(segments.length ? file.name : file.relativePath)}</a>
            </td>
            <td class="mono">${esc(file.sizeFormatted)}</td>
            <td class="mono muted">${esc(file.modifiedAt.replace('T', ' ').slice(0, 19))} UTC</td>
            <td class="right">
              <a href="${esc(file.url)}" class="dl-btn" download>Download DMG</a>
            </td>
          </tr>`)
                    .join('')
                : `<tr><td colspan="4" class="empty">No macOS installers currently uploaded to <code>${esc(canonicalFolderUrl)}</code>.</td></tr>`;
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="dark">
  <title>RAVN macOS Installers — ${esc(canonicalFolderUrl)}</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif;
      background: radial-gradient(circle at top center, #0e1a36 0%, #05070e 65%);
      color: #f5f7fb;
      padding: 40px 18px;
    }
    .wrap {
      max-width: 960px;
      margin: 0 auto;
      background: rgba(13, 19, 36, 0.86);
      border: 1px solid rgba(148, 198, 255, 0.22);
      border-radius: 22px;
      padding: 28px;
      box-shadow: 0 28px 80px rgba(0, 0, 0, 0.72);
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 18px;
    }
    h1 { margin: 0; font-size: 22px; letter-spacing: -0.02em; }
    .crumb { font-size: 13px; color: #7ee2ff; text-decoration: none; font-weight: 600; }
    .sub { margin: 0 0 20px; color: rgba(235, 240, 248, 0.72); font-size: 14px; }
    .table-scroll { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; min-width: 560px; }
    th, td {
      padding: 13px 12px;
      text-align: left;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 14px;
    }
    th {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: rgba(235, 240, 248, 0.56);
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
    .muted { color: rgba(235, 240, 248, 0.65); }
    .right { text-align: right; }
    .dmg-link { color: #ffffff; text-decoration: none; font-weight: 650; }
    .dmg-link:hover { color: #7ee2ff; text-decoration: underline; }
    .dl-btn {
      display: inline-block;
      padding: 7px 14px;
      border-radius: 999px;
      background: linear-gradient(135deg, #67e8f9 0%, #38bdf8 100%);
      color: #030712;
      font-size: 12.5px;
      font-weight: 700;
      text-decoration: none;
    }
    .empty { text-align: center; color: rgba(235, 240, 248, 0.6); padding: 28px 12px; }
    code { color: #7ee2ff; }
  </style>
</head>
<body>
  <main class="wrap">
    <div class="top">
      <h1>macOS Download Directory — <code>${esc(canonicalFolderUrl)}</code></h1>
      <a href="/" class="crumb">← Back to RAVN</a>
    </div>
    <p class="sub">Direct macOS Apple Silicon &amp; Universal installer packages hosted by Purrfect Pal Studio (<code>Ravn DM</code>, <code>Ravn RP</code>, <code>Ravn VP</code>).</p>
    <div class="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Item</th>
            <th>Size</th>
            <th>Last Updated</th>
            <th class="right">Action</th>
          </tr>
        </thead>
        <tbody>${parentRowHtml}${dirRowsHtml}${fileRowsHtml}</tbody>
      </table>
    </div>
  </main>
</body>
</html>`);
            return;
        }
        const fileName = segments[segments.length - 1];
        if (stat.isFile() && DownloadController.isAllowedInstallerExtension(fileName)) {
            DownloadController.sendInstallerResponse(res, targetPath, fileName);
            return;
        }
        res.status(404).json({
            success: false,
            error: 'macOS installer not found in /downloads/macos/.',
            folder: '/downloads/macos/',
        });
    }
    /**
     * GET /downloads/macos/ (legacy wrapper kept for compatibility)
     */
    static listMacosFolder(req, res) {
        DownloadController.handleMacosDownloadsRequest({ ...req, path: req.path || '/downloads/macos/' }, res);
    }
    /**
     * GET /downloads/macos/:filename (legacy wrapper kept for compatibility)
     */
    static serveMacosFolderFile(req, res) {
        const rawParam = typeof req.params?.filename === 'string' ? req.params.filename : '';
        const subPath = rawParam.startsWith('/downloads/macos')
            ? rawParam
            : `/downloads/macos/${rawParam.replace(/^\/+/, '')}`;
        DownloadController.handleMacosDownloadsRequest({ ...req, path: subPath }, res);
    }
    /**
     * GET /download/:filename?
     * GET /assets/macos/:filename?
     * Streams the requested DMG or archive with proper binary content headers, or redirects to GitHub Releases
     */
    static downloadFile(req, res) {
        const rawParam = req.params.filename;
        const candidate = typeof rawParam === 'string' ? path.basename(rawParam) : 'Ravn-Universal.dmg';
        const safeFilename = DownloadController.isSafeInstallerFilename(candidate)
            ? candidate
            : 'Ravn-Universal.dmg';
        const candidateFilenames = [safeFilename, 'Ravn-Universal.dmg'];
        const searchDirs = DownloadController.getInstallerSearchDirs(true);
        for (const targetName of candidateFilenames) {
            for (const dir of searchDirs) {
                const localFilePath = path.join(dir, targetName);
                try {
                    if (fs.existsSync(localFilePath) && fs.statSync(localFilePath).isFile()) {
                        res.setHeader('Content-Type', DownloadController.getInstallerContentType(targetName));
                        res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
                        res.setHeader('Cache-Control', 'public, max-age=86400');
                        const stream = fs.createReadStream(localFilePath);
                        stream.pipe(res);
                        return;
                    }
                }
                catch (_) { }
            }
        }
        return res.redirect(302, `https://github.com/Manoj-Shrees/Ravn-Download-manager/releases/latest/download/${safeFilename}`);
    }
    static findLocalProductInstaller(product, candidateFilenames) {
        const subfolder = PRODUCT_MACOS_SUBFOLDERS[product];
        const rootDir = DownloadController.getMacosDownloadsDir();
        // 1. Prioritize the product's dedicated folder under downloads/macos/<Ravn DM|Ravn RP|Ravn VP>/
        if (rootDir) {
            const productDir = path.join(rootDir, subfolder);
            try {
                if (fs.existsSync(productDir) && fs.statSync(productDir).isDirectory()) {
                    // 1a. Check preferred filenames first
                    for (const candidate of candidateFilenames) {
                        const p = path.join(productDir, candidate);
                        if (fs.existsSync(p) && fs.statSync(p).isFile()) {
                            return {
                                filePath: p,
                                fileName: candidate,
                                relativeUrl: `/downloads/macos/${encodeURIComponent(subfolder)}/${encodeURIComponent(candidate)}`,
                            };
                        }
                    }
                    // 1b. Auto-pick newest .dmg (or .pkg/.zip) uploaded to that product's subfolder
                    const anyInstallers = fs
                        .readdirSync(productDir)
                        .filter((name) => !name.startsWith('.') && DownloadController.isAllowedInstallerExtension(name))
                        .map((name) => {
                        const p = path.join(productDir, name);
                        const stat = fs.statSync(p);
                        return { name, path: p, stat };
                    })
                        .filter((item) => item.stat.isFile())
                        .sort((a, b) => {
                        const dmgDiff = Number(b.name.toLowerCase().endsWith('.dmg')) - Number(a.name.toLowerCase().endsWith('.dmg'));
                        if (dmgDiff !== 0)
                            return dmgDiff;
                        return b.stat.mtimeMs - a.stat.mtimeMs;
                    });
                    if (anyInstallers.length > 0) {
                        const picked = anyInstallers[0];
                        return {
                            filePath: picked.path,
                            fileName: picked.name,
                            relativeUrl: `/downloads/macos/${encodeURIComponent(subfolder)}/${encodeURIComponent(picked.name)}`,
                        };
                    }
                }
            }
            catch (_) { }
        }
        // 2. Fallback to legacy flat installer directories strictly by product-specific filenames
        const fallbackDirs = [
            ...DownloadController.getPublicSubdirCandidates('downloads/macos'),
            ...DownloadController.getPublicSubdirCandidates('assets/macos'),
            path.resolve(__dirname, '../../downloads'),
            path.resolve(__dirname, '../../public/downloads'),
        ];
        for (const targetName of candidateFilenames) {
            for (const dir of fallbackDirs) {
                const fullPath = path.join(dir, targetName);
                try {
                    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
                        const normalized = fullPath.replace(/\\/g, '/');
                        const pubMarker = '/public/';
                        const idx = normalized.lastIndexOf(pubMarker);
                        const relUrl = idx >= 0
                            ? `/${normalized.slice(idx + pubMarker.length).split('/').map((s) => encodeURIComponent(s)).join('/')}`
                            : `/assets/macos/${encodeURIComponent(targetName)}`;
                        return {
                            filePath: fullPath,
                            fileName: targetName,
                            relativeUrl: relUrl,
                        };
                    }
                }
                catch (_) { }
            }
        }
        return null;
    }
    static PRODUCT_DMG_CANDIDATES = {
        dm: ['Ravn-Universal.dmg', 'Ravn-DM-Universal.dmg', 'Ravn-AppleSilicon.dmg'],
        player: ['Ravn-VP-Universal.dmg', 'RavnPlayer-Universal.dmg', 'Ravn-Player-Universal.dmg', 'RavnVP-Universal.dmg'],
        remote: ['Ravn-RP-Universal.dmg', 'RavnRemotePlay-Universal.dmg', 'Ravn-Remote-Play-Universal.dmg', 'RavnRP-Universal.dmg'],
    };
    static appendStorePlatformHint(urlStr, platform) {
        if (!urlStr.includes('apps.apple.com/app/'))
            return urlStr;
        const hintMap = {
            macos: 'mac',
            ios: 'iphone',
            visionos: 'vision',
            tvos: 'appleTV',
        };
        const sep = urlStr.includes('?') ? '&' : '?';
        return `${urlStr}${sep}platform=${hintMap[platform]}`;
    }
    static getProductDmgDirectUrl(product) {
        const fileMap = {
            dm: 'Ravn-Universal.dmg',
            remote: 'Ravn-RP-Universal.dmg',
            player: 'Ravn-VP-Universal.dmg',
        };
        return `/downloads/macos/${encodeURIComponent(PRODUCT_MACOS_SUBFOLDERS[product])}/${encodeURIComponent(fileMap[product])}`;
    }
    static getCatalogData() {
        const playerDmg = DownloadController.findLocalProductInstaller('player', DownloadController.PRODUCT_DMG_CANDIDATES.player);
        const dmDmg = DownloadController.findLocalProductInstaller('dm', DownloadController.PRODUCT_DMG_CANDIDATES.dm);
        const remoteDmg = DownloadController.findLocalProductInstaller('remote', DownloadController.PRODUCT_DMG_CANDIDATES.remote);
        return {
            player: {
                product: 'player',
                name: 'RAVN Player Pro',
                bundleId: 'Purrfect-pal-studio.Ravn-Player',
                supportedPlatforms: ['macos', 'ios', 'visionos', 'tvos'],
                availabilitySummary: 'Available on macOS, iOS App Store, visionOS & Apple TV',
                macosFolder: DownloadController.getProductMacosFolderUrl('player'),
                macosDirectUrl: playerDmg ? playerDmg.relativeUrl : DownloadController.getProductDmgDirectUrl('player'),
                targets: [
                    { platform: 'macos', label: 'macOS (Apple Silicon & Intel)', shortLabel: 'macOS', route: DownloadController.getProductDmgDirectUrl('player'), distribution: playerDmg ? 'direct-dmg' : 'app-store' },
                    { platform: 'ios', label: 'iOS & iPadOS App Store', shortLabel: 'iOS App Store', route: '/download/player/ios', distribution: 'app-store' },
                    { platform: 'visionos', label: 'visionOS (Apple Vision Pro)', shortLabel: 'visionOS', route: '/download/player/visionos', distribution: 'app-store' },
                    { platform: 'tvos', label: 'Apple TV (tvOS 4K)', shortLabel: 'Apple TV', route: '/download/player/tvos', distribution: 'app-store' },
                ],
            },
            dm: {
                product: 'dm',
                name: 'RAVN Download Manager Turbo',
                bundleId: 'Purrfect-pal-studio.Ravn',
                supportedPlatforms: ['macos', 'ios'],
                availabilitySummary: 'Available exclusively on macOS & iOS App Store',
                macosFolder: DownloadController.getProductMacosFolderUrl('dm'),
                macosDirectUrl: dmDmg ? dmDmg.relativeUrl : DownloadController.getProductDmgDirectUrl('dm'),
                targets: [
                    { platform: 'macos', label: 'macOS Universal Installer', shortLabel: 'macOS', route: DownloadController.getProductDmgDirectUrl('dm'), distribution: 'direct-dmg' },
                    { platform: 'ios', label: 'iOS & iPadOS App Store', shortLabel: 'iOS App Store', route: '/download/dm/ios', distribution: 'app-store' },
                ],
            },
            remote: {
                product: 'remote',
                name: 'RAVN Remote Play',
                bundleId: 'Purrfect-pal-studio.Ravn-remote-play',
                supportedPlatforms: ['macos', 'ios', 'visionos', 'tvos'],
                availabilitySummary: 'Available on macOS, iOS App Store, visionOS & Apple TV',
                macosFolder: DownloadController.getProductMacosFolderUrl('remote'),
                macosDirectUrl: remoteDmg ? remoteDmg.relativeUrl : DownloadController.getProductDmgDirectUrl('remote'),
                targets: [
                    { platform: 'macos', label: 'macOS (Apple Silicon & Intel)', shortLabel: 'macOS', route: DownloadController.getProductDmgDirectUrl('remote'), distribution: remoteDmg ? 'direct-dmg' : 'app-store' },
                    { platform: 'ios', label: 'iOS & iPadOS App Store', shortLabel: 'iOS App Store', route: '/download/remote/ios', distribution: 'app-store' },
                    { platform: 'visionos', label: 'visionOS (Apple Vision Pro)', shortLabel: 'visionOS', route: '/download/remote/visionos', distribution: 'app-store' },
                    { platform: 'tvos', label: 'Apple TV (tvOS 4K)', shortLabel: 'Apple TV', route: '/download/remote/tvos', distribution: 'app-store' },
                ],
            },
        };
    }
    /**
     * GET /api/v1/downloads/catalog
     * Returns exact platform availability and download routes for all live RAVN products.
     */
    static getPlatformCatalog(_req, res) {
        res.status(200).json({
            success: true,
            macosDownloadsFolder: '/downloads/macos/',
            productFolders: {
                dm: DownloadController.getProductMacosFolderUrl('dm'),
                remote: DownloadController.getProductMacosFolderUrl('remote'),
                player: DownloadController.getProductMacosFolderUrl('player'),
            },
            macosDmgFiles: DownloadController.listMacosFolderEntries(),
            products: DownloadController.getCatalogData(),
        });
    }
    static serveProductPlatform(product, platform, res) {
        // 1. Direct macOS DMG binary delivery from ravn-app/public/downloads/macos/<Product Folder>/
        if (platform === 'macos') {
            const localDmg = DownloadController.findLocalProductInstaller(product, DownloadController.PRODUCT_DMG_CANDIDATES[product]);
            if (localDmg) {
                DownloadController.sendInstallerResponse(res, localDmg.filePath, localDmg.fileName);
                return;
            }
            const customMacUrl = config.downloads[product].macosUrl;
            if (customMacUrl && customMacUrl.startsWith('http')) {
                res.redirect(302, customMacUrl);
                return;
            }
            if (product === 'dm') {
                res.redirect(302, 'https://github.com/Manoj-Shrees/Ravn-Download-manager/releases/latest/download/Ravn-Universal.dmg');
                return;
            }
            const fallbackStore = config.downloads[product].iosUrl;
            res.redirect(302, DownloadController.appendStorePlatformHint(fallbackStore, 'macos'));
            return;
        }
        // 2. iOS App Store, visionOS & Apple TV (tvOS) App Store routing
        if (product === 'dm') {
            res.redirect(302, DownloadController.appendStorePlatformHint(config.downloads.dm.iosUrl, 'ios'));
            return;
        }
        const storeCfg = config.downloads[product];
        const targetUrl = platform === 'visionos'
            ? storeCfg.visionosUrl
            : platform === 'tvos'
                ? storeCfg.tvosUrl
                : storeCfg.iosUrl;
        res.redirect(302, DownloadController.appendStorePlatformHint(targetUrl, platform));
    }
    /**
     * GET /download/:product/:platform
     * Serves local macOS DMG installer if available for that product subfolder (Ravn DM / Ravn RP / Ravn VP),
     * or redirects to official Apple Store listing.
     * Strictly enforces platform availability (DM Turbo = macOS & iOS only; Player Pro & Remote Play = all 4 Apple platforms).
     */
    static downloadForPlatform(req, res) {
        const rawProduct = String(req.params.product || '').toLowerCase();
        const rawPlatform = String(req.params.platform || '').toLowerCase();
        const platformAliases = {
            mac: 'macos',
            macos: 'macos',
            osx: 'macos',
            ios: 'ios',
            iphone: 'ios',
            ipad: 'ios',
            ipados: 'ios',
            appstore: 'ios',
            vision: 'visionos',
            visionos: 'visionos',
            tv: 'tvos',
            tvos: 'tvos',
            appletv: 'tvos',
            'apple-tv': 'tvos',
        };
        const catalog = DownloadController.getCatalogData();
        const entry = catalog[rawProduct];
        const platform = platformAliases[rawPlatform];
        if (!entry || !platform) {
            res.status(404).json({
                success: false,
                error: 'Unknown product or Apple platform requested.',
                validProducts: Object.keys(catalog),
                validPlatforms: ['macos', 'ios', 'visionos', 'tvos'],
            });
            return;
        }
        if (!entry.supportedPlatforms.includes(platform)) {
            res.status(404).json({
                success: false,
                available: false,
                product: entry.product,
                platform,
                supportedPlatforms: entry.supportedPlatforms,
                error: `${entry.name} is available exclusively on ${entry.supportedPlatforms.join(' and ')} (not ${platform}).`,
            });
            return;
        }
        DownloadController.serveProductPlatform(entry.product, platform, res);
    }
}
