import { Request, Response } from 'express';
export declare class DeepLinkController {
    /**
     * GET /.well-known/apple-app-site-association
     * GET /apple-app-site-association
     *
     * Serves Apple's Universal Links association manifest with exact JSON content-type
     * and no redirects (required by Apple's AASA CDN validator across iOS, macOS, visionOS, and tvOS).
     */
    static serveAppleAppSiteAssociation(_req: Request, res: Response): void;
    /**
     * GET /api/v1/deeplink/spec
     * Public contract specification documenting all RAVN URL schemes, Universal Links, and App IDs.
     */
    static getSpec(_req: Request, res: Response): void;
    /**
     * POST /api/v1/deeplink/build
     * Builds normalized custom-scheme and HTTPS Universal Link direct-activation URLs.
     */
    static buildLinks(req: Request, res: Response): void;
}
