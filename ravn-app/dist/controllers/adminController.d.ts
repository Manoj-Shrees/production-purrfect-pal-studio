import { Request, Response } from 'express';
export declare class AdminController {
    /**
     * Constant-time verification helper shared with rate limiters
     */
    static isAuthorizedAdminRequest(req: Request): boolean;
    /**
     * Middleware to check ADMIN_API_KEY / ADMIN_KEY / PPS_KEY
     */
    static authMiddleware(req: Request, res: Response, next: () => void): void;
    /**
     * GET /api/v1/admin/reports/overview
     * Comprehensive high-level executive report for Ravn Download Manager
     */
    static getOverviewReport(_req: Request, res: Response): Promise<void>;
    /**
     * GET /api/v1/admin/licenses
     * Searchable & filterable license ledger
     */
    static getLicenses(req: Request, res: Response): Promise<void>;
    /**
     * GET /api/v1/admin/devices
     * List of active and historical connected hardware machines
     */
    static getDevices(req: Request, res: Response): Promise<void>;
    /**
     * GET /api/v1/admin/audit-logs
     * Security, telemetry, and license activation logs
     */
    static getAuditLogs(req: Request, res: Response): Promise<void>;
    /**
     * GET /api/v1/admin/analytics
     * Platform OS distribution, plan distribution, and device metrics
     */
    static getAnalytics(_req: Request, res: Response): Promise<void>;
    /**
     * POST /api/v1/admin/licenses/:id/reset-devices
     * Unbind all devices for a given license
     */
    static resetDeviceActivations(req: Request, res: Response): Promise<void>;
    /**
     * DELETE /api/v1/admin/devices/:id
     * POST /api/v1/admin/devices/:id/unlink
     * Unlink/deactivate an individual hardware device activation
     */
    static unlinkDevice(req: Request, res: Response): Promise<void>;
    /**
     * POST /api/v1/admin/licenses/generate
     */
    static generateManualLicense(req: Request, res: Response): Promise<void>;
    /**
     * PATCH /api/v1/admin/licenses/:id
     */
    static updateLicense(req: Request, res: Response): Promise<void>;
    /**
     * POST /api/v1/admin/licenses/:id/extend
     */
    static extendLicense(req: Request, res: Response): Promise<void>;
    /**
     * POST /api/v1/admin/licenses/:id/reactivate
     */
    static reactivateLicense(req: Request, res: Response): Promise<void>;
    /**
     * DELETE /api/v1/admin/licenses/:id
     */
    static deleteLicense(req: Request, res: Response): Promise<void>;
    /**
     * POST /api/v1/admin/licenses/revoke
     */
    static revokeLicense(req: Request, res: Response): Promise<void>;
    /**
     * GET /api/v1/admin/stats (Legacy endpoint kept for compatibility)
     */
    static getStats(_req: Request, res: Response): Promise<void>;
    /**
     * GET /api/v1/admin/config
     * Live licensing backend configuration & capabilities for Purrfect Pal Studio Admin App.
     */
    static getAdminConfig(_req: Request, res: Response): Promise<void>;
    /**
     * GET /api/v1/admin/apple-review/status
     * Returns live Apple App Store Review license security configuration, active seats, and audit events.
     */
    static getAppleReviewStatus(_req: Request, res: Response): Promise<void>;
    /**
     * POST /api/v1/admin/apple-review/toggle
     * Live master kill-switch for the Apple App Store Review license (also updates DB status).
     */
    static toggleAppleReviewAccess(req: Request, res: Response): Promise<void>;
    /**
     * POST /api/v1/admin/apple-review/reset-devices
     * Clears all device activations bound to the Apple App Store Review license for fresh review rounds.
     */
    static resetAppleReviewDevices(_req: Request, res: Response): Promise<void>;
}
