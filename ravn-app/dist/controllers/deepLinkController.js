import { DeepLinkService } from '../services/deepLinkService.js';
export class DeepLinkController {
    /**
     * GET /.well-known/apple-app-site-association
     * GET /apple-app-site-association
     *
     * Serves Apple's Universal Links association manifest with exact JSON content-type
     * and no redirects (required by Apple's AASA CDN validator across iOS, macOS, visionOS, and tvOS).
     */
    static serveAppleAppSiteAssociation(_req, res) {
        const aasa = DeepLinkService.buildAppleAppSiteAssociation();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.status(200).send(JSON.stringify(aasa, null, 2));
    }
    /**
     * GET /api/v1/deeplink/spec
     * Public contract specification documenting all RAVN URL schemes, Universal Links, and App IDs.
     */
    static getSpec(_req, res) {
        res.status(200).json(DeepLinkService.getPublicDeepLinkSpec());
    }
    /**
     * POST /api/v1/deeplink/build
     * Builds normalized custom-scheme and HTTPS Universal Link direct-activation URLs.
     */
    static buildLinks(req, res) {
        const { productType, product, licenseKey, key, email, token, deviceId } = req.body || {};
        const resolvedKey = String(licenseKey || key || '').trim().toUpperCase();
        if (!resolvedKey) {
            res.status(400).json({
                success: false,
                error: 'A licenseKey (or key) is required to build a direct activation deep link.',
            });
            return;
        }
        const bundle = DeepLinkService.buildActivationLinks({
            productType: String(productType || product || 'player'),
            licenseKey: resolvedKey,
            email: email ? String(email) : undefined,
            token: token ? String(token) : undefined,
            deviceId: deviceId ? String(deviceId) : undefined,
        });
        res.status(200).json({
            success: true,
            ...bundle,
        });
    }
}
