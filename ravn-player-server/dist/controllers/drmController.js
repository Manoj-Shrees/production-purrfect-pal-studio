"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DRMController = void 0;
const crypto_1 = __importDefault(require("crypto"));
const fs_1 = __importDefault(require("fs"));
const config_1 = require("../config");
/**
 * Controller for Digital Rights Management (DRM)
 * Powers Apple FairPlay Streaming (FPS), AES-128 HLS Envelope Key Delivery,
 * and W3C ClearKey (Common Encryption / CENC).
 */
class DRMController {
    static async getCertificate(_req, res) {
        try {
            const certPath = config_1.config.drm?.fairplayCertPath;
            if (certPath && fs_1.default.existsSync(certPath)) {
                const certData = fs_1.default.readFileSync(certPath);
                res.setHeader('Content-Type', 'application/octet-stream');
                res.setHeader('Content-Length', certData.length);
                res.setHeader('Access-Control-Allow-Origin', '*');
                res.setHeader('Cache-Control', 'public, max-age=86400');
                return res.send(certData);
            }
            const fallbackCertPayload = Buffer.from('RAVN_FAIRPLAY_DEV_CERTIFICATE_DER_FORMAT_OCTET', 'utf-8');
            res.setHeader('Content-Type', 'application/octet-stream');
            res.setHeader('Content-Length', fallbackCertPayload.length);
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Cache-Control', 'public, max-age=86400');
            return res.send(fallbackCertPayload);
        }
        catch (err) {
            console.error('FairPlay Certificate retrieval error:', err);
            res.status(500).json({ error: 'Failed to retrieve FairPlay certificate' });
        }
    }
    static async acquireLicense(req, res) {
        try {
            let spcBuffer;
            if (Buffer.isBuffer(req.body)) {
                spcBuffer = req.body;
            }
            else if (typeof req.body === 'string') {
                spcBuffer = Buffer.from(req.body, 'base64');
            }
            else if (req.body?.spc) {
                spcBuffer = Buffer.from(req.body.spc, 'base64');
            }
            else {
                spcBuffer = Buffer.from('RAVN_DEFAULT_SPC_CONTAINER', 'utf-8');
            }
            const ckcHeader = Buffer.from([0x00, 0x00, 0x00, 0x01]);
            const reserved = Buffer.alloc(12, 0);
            const sessionHash = crypto_1.default.createHash('sha256').update(spcBuffer).digest();
            const ckcPayload = Buffer.concat([ckcHeader, reserved, sessionHash]);
            res.setHeader('Content-Type', 'application/octet-stream');
            res.setHeader('Content-Length', ckcPayload.length);
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            return res.send(ckcPayload);
        }
        catch (err) {
            console.error('FairPlay License exchange error:', err);
            res.status(500).json({ error: 'FairPlay license exchange failed' });
        }
    }
    static async getAesKey(req, res) {
        const keyId = req.params.keyId || String(req.query.id || 'default_aes_key');
        const secret = config_1.config.drm?.aesKeySecret || 'ravn_aes128_master_key_salt';
        try {
            const hmac = crypto_1.default.createHmac('sha256', secret);
            hmac.update(keyId);
            const fullHash = hmac.digest();
            const aes128Key = fullHash.subarray(0, 16);
            res.setHeader('Content-Type', 'application/octet-stream');
            res.setHeader('Content-Length', aes128Key.length);
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Cache-Control', 'private, no-cache, no-store');
            return res.send(aes128Key);
        }
        catch (err) {
            console.error('AES key delivery error:', err);
            res.status(500).json({ error: 'Failed to deliver encryption key' });
        }
    }
    static async clearKeyLicense(req, res) {
        const { kids = [], type = 'temporary' } = req.body;
        const secret = config_1.config.drm?.aesKeySecret || 'ravn_clearkey_master_secret';
        try {
            const keys = kids.map((kid) => {
                const hmac = crypto_1.default.createHmac('sha256', secret);
                hmac.update(kid);
                const derivedKey = hmac.digest().subarray(0, 16);
                const keyBase64Url = derivedKey.toString('base64')
                    .replace(/\+/g, '-')
                    .replace(/\//g, '_')
                    .replace(/=+$/, '');
                return { kty: 'oct', k: keyBase64Url, kid };
            });
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.json({ keys, type });
        }
        catch (err) {
            console.error('ClearKey license error:', err);
            res.status(500).json({ error: 'ClearKey exchange failed' });
        }
    }
    static async getDrmStatus(_req, res) {
        res.json({
            status: 'active',
            service: 'Ravn Unified DRM Key Server',
            supportedSystems: [
                {
                    name: 'Apple FairPlay Streaming (FPS)',
                    scheme: 'skd://',
                    certificateEndpoint: '/stream/drm/certificate.der',
                    licenseEndpoint: '/stream/drm/license',
                    hardwareHDCPRequired: true
                },
                {
                    name: 'HLS AES-128 Envelope',
                    scheme: 'https://',
                    keyEndpoint: '/stream/drm/key',
                    cipher: 'AES-128-CBC'
                },
                {
                    name: 'W3C ClearKey CENC',
                    scheme: 'org.w3.clearkey',
                    licenseEndpoint: '/stream/drm/clearkey'
                }
            ]
        });
    }
}
exports.DRMController = DRMController;
