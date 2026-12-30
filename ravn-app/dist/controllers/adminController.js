import { dbPool } from '../db/connection.js';
import { LicenseService } from '../services/licenseService.js';
import { CryptoService } from '../services/cryptoService.js';
import { AppleReviewSecurity } from '../services/appleReviewSecurity.js';
import { DeepLinkService } from '../services/deepLinkService.js';
import { EmailService } from '../services/emailService.js';
import { config } from '../config.js';
function normalizeAdminProductType(raw) {
    if (typeof raw !== 'string' || !raw.trim())
        return undefined;
    const lower = raw.trim().toLowerCase();
    if (lower === 'remote-play' || lower === 'remote_play' || lower === 'remoteplay')
        return 'remote';
    if (lower === 'suite' || lower === 'player' || lower === 'dm' || lower === 'remote' || lower === 'kine' || lower === 'editor') {
        return lower;
    }
    return undefined;
}
function planIncludesRelay(productType, planType) {
    const prod = (productType || '').toLowerCase();
    const plan = (planType || '').toLowerCase();
    if (plan === 'proplus_monthly' || plan === 'proplus_annual' || plan === 'family')
        return true;
    if (prod === 'suite' && plan === 'lifetime')
        return true;
    return false;
}
export class AdminController {
    /**
     * Constant-time verification helper shared with rate limiters
     */
    static isAuthorizedAdminRequest(req) {
        const configuredKeys = [
            config.admin.apiKey,
            config.admin.adminKey,
            config.admin.proxyKey,
        ].filter((v) => typeof v === 'string' && v.trim().length > 0);
        if (configuredKeys.length === 0) {
            return config.nodeEnv !== 'production';
        }
        const rawAuth = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
        const bearer = rawAuth.startsWith('Bearer ') ? rawAuth.slice(7).trim() : rawAuth.trim();
        const candidates = [
            req.headers['x-api-key'],
            req.headers['x-proxy-key'],
            req.headers['x-admin-token'],
            bearer,
        ]
            .filter((v) => typeof v === 'string' && v.trim().length > 0)
            .map(v => v.trim());
        return candidates.some(token => configuredKeys.some(expected => CryptoService.verifyConstantTime(token, expected)));
    }
    /**
     * Middleware to check ADMIN_API_KEY / ADMIN_KEY / PPS_KEY
     */
    static authMiddleware(req, res, next) {
        const configuredKeys = [
            config.admin.apiKey,
            config.admin.adminKey,
            config.admin.proxyKey,
        ].filter((v) => typeof v === 'string' && v.trim().length > 0);
        if (configuredKeys.length === 0) {
            if (config.nodeEnv === 'production') {
                res.status(401).json({ error: 'Server admin keys are not configured.' });
                return;
            }
            next();
            return;
        }
        if (AdminController.isAuthorizedAdminRequest(req)) {
            next();
            return;
        }
        res.status(401).json({ error: 'Unauthorized: Invalid administrative API key.' });
    }
    /**
     * GET /api/v1/admin/reports/overview
     * Comprehensive high-level executive report for Ravn Download Manager
     */
    static async getOverviewReport(_req, res) {
        try {
            const [totalLic] = await dbPool.execute('SELECT COUNT(*) as count FROM licenses');
            const [activeLic] = await dbPool.execute('SELECT COUNT(*) as count FROM licenses WHERE status = "active"');
            const [expiredLic] = await dbPool.execute('SELECT COUNT(*) as count FROM licenses WHERE status = "expired" OR (expires_at IS NOT NULL AND expires_at < NOW())');
            const [revokedLic] = await dbPool.execute('SELECT COUNT(*) as count FROM licenses WHERE status = "revoked"');
            const [trialLic] = await dbPool.execute('SELECT COUNT(*) as count FROM licenses WHERE plan_type = "trial"');
            const [activeDev] = await dbPool.execute('SELECT COUNT(*) as count FROM license_activations WHERE is_active = TRUE');
            const [customers] = await dbPool.execute('SELECT COUNT(*) as count FROM customers');
            const [activeSubs] = await dbPool.execute('SELECT COUNT(*) as count FROM subscriptions WHERE status = "active"');
            // Plan & Product breakdown
            const [planBreakdown] = await dbPool.execute('SELECT plan_type, COUNT(*) as count FROM licenses GROUP BY plan_type');
            const [productBreakdown] = await dbPool.execute('SELECT COALESCE(product_type, "suite") as product_type, COUNT(*) as count FROM licenses GROUP BY product_type');
            // Product-aware MRR & Gross Revenue across Remote Play (incl. Pro+ 5G), Player Pro, DM Turbo, Kine AI & Suite
            const [activeByProductAndPlan] = await dbPool.execute(`SELECT COALESCE(product_type, "suite") as product_type, plan_type, COUNT(*) as count
         FROM licenses
         WHERE status = "active"
         GROUP BY COALESCE(product_type, "suite"), plan_type`);
            const unitPricesUSD = {
                remote: {
                    monthly: { mrr: 4.99, gross: 4.99 },
                    annual: { mrr: 39.99 / 12, gross: 39.99 },
                    lifetime: { mrr: 0, gross: 69.99 },
                    family: { mrr: 0, gross: 119.99 },
                    proplus_monthly: { mrr: 5.99, gross: 5.99 },
                    proplus_annual: { mrr: 49.99 / 12, gross: 49.99 },
                },
                player: {
                    monthly: { mrr: 3.99, gross: 3.99 },
                    annual: { mrr: 34.99 / 12, gross: 34.99 },
                    lifetime: { mrr: 0, gross: 49.99 },
                    family: { mrr: 0, gross: 89.99 },
                },
                dm: {
                    monthly: { mrr: 5.99, gross: 5.99 },
                    annual: { mrr: 49.99 / 12, gross: 49.99 },
                    lifetime: { mrr: 0, gross: 99.99 },
                    family: { mrr: 0, gross: 149.99 },
                },
                kine: {
                    monthly: { mrr: 5.99, gross: 5.99 },
                    annual: { mrr: 49.99 / 12, gross: 49.99 },
                    lifetime: { mrr: 0, gross: 99.99 },
                    family: { mrr: 0, gross: 149.99 },
                },
                suite: {
                    monthly: { mrr: 5.99, gross: 5.99 },
                    annual: { mrr: 49.99 / 12, gross: 49.99 },
                    lifetime: { mrr: 0, gross: 99.99 },
                    family: { mrr: 0, gross: 149.99 },
                    proplus_monthly: { mrr: 5.99, gross: 5.99 },
                    proplus_annual: { mrr: 49.99 / 12, gross: 49.99 },
                },
            };
            let mrr = 0;
            let totalRevenueEst = 0;
            for (const row of activeByProductAndPlan) {
                const prod = String(row.product_type || 'suite').toLowerCase();
                const plan = String(row.plan_type || '').toLowerCase();
                const cnt = Number(row.count || 0);
                const pricing = unitPricesUSD[prod]?.[plan] || unitPricesUSD.dm[plan];
                if (pricing && cnt > 0) {
                    mrr += cnt * pricing.mrr;
                    totalRevenueEst += cnt * pricing.gross;
                }
            }
            // Recent 10 activations
            const [recentActivations] = await dbPool.execute(`SELECT a.id, a.device_id, a.device_name, a.os_version, a.app_version, a.ip_address,
                a.activated_at, a.last_ping_at, a.is_active,
                l.license_key, l.plan_type, COALESCE(l.product_type, 'suite') as product_type,
                l.status as license_status,
                c.email as customer_email, c.name as customer_name
         FROM license_activations a
         JOIN licenses l ON a.license_id = l.id
         JOIN customers c ON l.customer_id = c.id
         ORDER BY a.last_ping_at DESC LIMIT 10`);
            res.status(200).json({
                success: true,
                data: {
                    metrics: {
                        totalLicenses: totalLic[0].count,
                        activeLicenses: activeLic[0].count,
                        expiredLicenses: expiredLic[0].count,
                        revokedLicenses: revokedLic[0].count,
                        trialLicenses: trialLic[0].count,
                        activeDevices: activeDev[0].count,
                        totalCustomers: customers[0].count,
                        activeSubscriptions: activeSubs[0].count,
                        estimatedMRR: Math.round(mrr * 100) / 100,
                        estimatedGrossRevenue: Math.round(totalRevenueEst * 100) / 100,
                        systemHealth: 'OPERATIONAL',
                        appVersion: '2.6.0'
                    },
                    planBreakdown: planBreakdown.reduce((acc, row) => {
                        acc[row.plan_type] = row.count;
                        return acc;
                    }, {}),
                    productBreakdown: productBreakdown.reduce((acc, row) => {
                        acc[row.product_type] = row.count;
                        return acc;
                    }, {}),
                    recentActivations
                }
            });
        }
        catch (err) {
            console.error('[AdminController.getOverviewReport] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * GET /api/v1/admin/licenses
     * Searchable & filterable license ledger
     */
    static async getLicenses(req, res) {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
            const offset = (page - 1) * limit;
            const search = (req.query.search || '').trim();
            const statusFilter = (req.query.status || '').trim();
            const planFilter = (req.query.planType || '').trim();
            const productFilter = (req.query.productType || '').trim();
            let whereClauses = ['1=1'];
            let params = [];
            if (search) {
                whereClauses.push('(l.license_key LIKE ? OR c.email LIKE ? OR c.name LIKE ?)');
                const searchWildcard = `%${search}%`;
                params.push(searchWildcard, searchWildcard, searchWildcard);
            }
            if (statusFilter && statusFilter !== 'all') {
                whereClauses.push('l.status = ?');
                params.push(statusFilter);
            }
            if (planFilter && planFilter !== 'all') {
                whereClauses.push('l.plan_type = ?');
                params.push(planFilter);
            }
            if (productFilter && productFilter !== 'all') {
                const normalizedProd = normalizeAdminProductType(productFilter) || productFilter;
                whereClauses.push("COALESCE(l.product_type, 'suite') = ?");
                params.push(normalizedProd);
            }
            const whereSql = whereClauses.join(' AND ');
            const [countResult] = await dbPool.execute(`SELECT COUNT(*) as total FROM licenses l JOIN customers c ON l.customer_id = c.id WHERE ${whereSql}`, params);
            const total = countResult[0].total;
            const [rows] = await dbPool.execute(`SELECT l.id, l.license_key, COALESCE(l.product_type, 'suite') as product_type, l.plan_type, l.status, l.max_activations, l.activations_count,
                l.issued_at, l.expires_at, l.revoked_at, l.revocation_reason,
                c.id as customer_id, c.email as customer_email, c.name as customer_name
         FROM licenses l
         JOIN customers c ON l.customer_id = c.id
         WHERE ${whereSql}
         ORDER BY l.issued_at DESC
         LIMIT ${limit} OFFSET ${offset}`, params);
            res.status(200).json({
                success: true,
                data: {
                    licenses: rows,
                    pagination: {
                        total,
                        page,
                        limit,
                        totalPages: Math.ceil(total / limit)
                    }
                }
            });
        }
        catch (err) {
            console.error('[AdminController.getLicenses] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * GET /api/v1/admin/devices
     * List of active and historical connected hardware machines
     */
    static async getDevices(req, res) {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
            const offset = (page - 1) * limit;
            const search = (req.query.search || '').trim();
            const productFilter = (req.query.productType || '').trim();
            let whereSql = '1=1';
            let params = [];
            if (search) {
                whereSql += ' AND (a.device_name LIKE ? OR a.device_id LIKE ? OR a.ip_address LIKE ? OR c.email LIKE ? OR l.license_key LIKE ?)';
                const sw = `%${search}%`;
                params.push(sw, sw, sw, sw, sw);
            }
            if (productFilter && productFilter !== 'all') {
                whereSql += " AND COALESCE(l.product_type, 'suite') = ?";
                params.push(productFilter);
            }
            const [countResult] = await dbPool.execute(`SELECT COUNT(*) as total
         FROM license_activations a
         JOIN licenses l ON a.license_id = l.id
         JOIN customers c ON l.customer_id = c.id
         WHERE ${whereSql}`, params);
            const total = countResult[0].total;
            const [rows] = await dbPool.execute(`SELECT a.id, a.device_id, a.device_name, a.os_version, a.app_version, a.ip_address,
                a.activated_at, a.last_ping_at, a.is_active,
                l.license_key, COALESCE(l.product_type, 'suite') as product_type, l.plan_type, l.status as license_status,
                c.email as customer_email, c.name as customer_name
         FROM license_activations a
         JOIN licenses l ON a.license_id = l.id
         JOIN customers c ON l.customer_id = c.id
         WHERE ${whereSql}
         ORDER BY a.last_ping_at DESC
         LIMIT ${limit} OFFSET ${offset}`, params);
            res.status(200).json({
                success: true,
                data: {
                    devices: rows,
                    pagination: {
                        total,
                        page,
                        limit,
                        totalPages: Math.ceil(total / limit)
                    }
                }
            });
        }
        catch (err) {
            console.error('[AdminController.getDevices] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * GET /api/v1/admin/audit-logs
     * Security, telemetry, and license activation logs
     */
    static async getAuditLogs(req, res) {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 40));
            const offset = (page - 1) * limit;
            const [countResult] = await dbPool.execute('SELECT COUNT(*) as total FROM audit_logs');
            const total = countResult[0].total;
            const [rows] = await dbPool.execute(`SELECT id, event_type, license_key, device_id, ip_address, details, created_at
         FROM audit_logs
         ORDER BY created_at DESC
         LIMIT ${limit} OFFSET ${offset}`);
            res.status(200).json({
                success: true,
                data: {
                    logs: rows,
                    pagination: {
                        total,
                        page,
                        limit,
                        totalPages: Math.ceil(total / limit)
                    }
                }
            });
        }
        catch (err) {
            console.error('[AdminController.getAuditLogs] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * GET /api/v1/admin/analytics
     * Platform OS distribution, plan distribution, and device metrics
     */
    static async getAnalytics(_req, res) {
        try {
            const [osDist] = await dbPool.execute(`SELECT os_version, COUNT(*) as count
         FROM license_activations
         WHERE is_active = TRUE
         GROUP BY os_version
         ORDER BY count DESC`);
            const [appVersions] = await dbPool.execute(`SELECT app_version, COUNT(*) as count
         FROM license_activations
         WHERE is_active = TRUE
         GROUP BY app_version
         ORDER BY count DESC`);
            const [plans] = await dbPool.execute(`SELECT plan_type, COUNT(*) as count
         FROM licenses
         GROUP BY plan_type`);
            res.status(200).json({
                success: true,
                data: {
                    osDistribution: osDist,
                    appVersions,
                    planDistribution: plans
                }
            });
        }
        catch (err) {
            console.error('[AdminController.getAnalytics] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * POST /api/v1/admin/licenses/:id/reset-devices
     * Unbind all devices for a given license
     */
    static async resetDeviceActivations(req, res) {
        try {
            const licenseIdOrKey = req.params.id || req.body.licenseKey;
            if (!licenseIdOrKey) {
                res.status(400).json({ success: false, error: 'License ID or key is required.' });
                return;
            }
            const [licRows] = await dbPool.execute('SELECT id, license_key FROM licenses WHERE id = ? OR license_key = ?', [licenseIdOrKey, licenseIdOrKey]);
            if (licRows.length === 0) {
                res.status(404).json({ success: false, error: 'License not found.' });
                return;
            }
            const license = licRows[0];
            await dbPool.execute('DELETE FROM license_activations WHERE license_id = ?', [license.id]);
            await dbPool.execute('UPDATE licenses SET activations_count = 0 WHERE id = ?', [license.id]);
            // Log audit event
            await dbPool.execute('INSERT INTO audit_logs (event_type, license_key, details) VALUES (?, ?, ?)', ['DEVICES_RESET_BY_ADMIN', license.license_key, JSON.stringify({ adminIp: req.ip })]);
            res.status(200).json({
                success: true,
                message: 'All device activations unlinked successfully.'
            });
        }
        catch (err) {
            console.error('[AdminController.resetDeviceActivations] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * DELETE /api/v1/admin/devices/:id
     * POST /api/v1/admin/devices/:id/unlink
     * Unlink/deactivate an individual hardware device activation
     */
    static async unlinkDevice(req, res) {
        try {
            const activationId = req.params.id;
            if (!activationId) {
                res.status(400).json({ success: false, error: 'Activation ID is required.' });
                return;
            }
            const [rows] = await dbPool.execute(`SELECT a.id, a.license_id, a.device_id, a.device_name, l.license_key
         FROM license_activations a
         JOIN licenses l ON a.license_id = l.id
         WHERE a.id = ? OR a.device_id = ?`, [activationId, activationId]);
            if (rows.length === 0) {
                res.status(404).json({ success: false, error: 'Device activation not found.' });
                return;
            }
            const act = rows[0];
            await dbPool.execute('DELETE FROM license_activations WHERE id = ?', [act.id]);
            await dbPool.execute('UPDATE licenses SET activations_count = GREATEST(0, activations_count - 1) WHERE id = ?', [act.license_id]);
            await dbPool.execute('INSERT INTO audit_logs (event_type, license_key, device_id, details) VALUES (?, ?, ?, ?)', [
                'DEVICE_UNLINKED_BY_ADMIN',
                act.license_key,
                act.device_id,
                JSON.stringify({ adminIp: req.ip, activationId: act.id, deviceName: act.device_name })
            ]);
            res.status(200).json({
                success: true,
                message: `Device "${act.device_name || act.device_id}" successfully unlinked from license.`
            });
        }
        catch (err) {
            console.error('[AdminController.unlinkDevice] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * POST /api/v1/admin/licenses/generate
     */
    static async generateManualLicense(req, res) {
        try {
            const { email, name, productType, planType: rawPlanType, maxDevices, expiresDays, sendEmail } = req.body;
            const planType = rawPlanType === 'yearly' ? 'annual' : rawPlanType;
            if (!email || !planType) {
                res.status(400).json({ error: 'email and planType (monthly, annual, lifetime, family, trial, proplus_monthly, proplus_annual) are required.' });
                return;
            }
            const validPlans = ['monthly', 'annual', 'lifetime', 'family', 'trial', 'proplus_monthly', 'proplus_annual'];
            if (!validPlans.includes(String(planType))) {
                res.status(400).json({ error: `Invalid planType '${planType}'. Must be one of: ${validPlans.join(', ')}.` });
                return;
            }
            const resolvedProduct = normalizeAdminProductType(productType) || 'suite';
            let expiresAt = null;
            if (expiresDays && Number(expiresDays) > 0) {
                expiresAt = new Date();
                expiresAt.setDate(expiresAt.getDate() + Number(expiresDays));
            }
            const parsedMaxDevices = maxDevices !== undefined && maxDevices !== null && Number(maxDevices) > 0
                ? parseInt(String(maxDevices), 10)
                : undefined;
            const license = await LicenseService.createLicense({
                email,
                name: name || 'Direct License Customer',
                productType: resolvedProduct,
                planType,
                maxDevices: parsedMaxDevices,
                expiresAt,
            });
            const resolvedSeats = parsedMaxDevices ?? (planType === 'family' ? 5 : (planType === 'lifetime' || resolvedProduct === 'remote' ? 2 : 1));
            const deepLinks = DeepLinkService.buildActivationLinks({
                productType: resolvedProduct,
                licenseKey: license.licenseKey,
                email: String(email).trim().toLowerCase(),
            });
            const includesRelay = planIncludesRelay(resolvedProduct, String(planType));
            if (sendEmail === true) {
                if (planType === 'trial') {
                    EmailService.sendTrialLicenseEmail({
                        email: String(email).trim().toLowerCase(),
                        name: name ? String(name).trim() : undefined,
                        licenseKey: license.licenseKey,
                        expiresAt: license.expiresAt,
                        productType: resolvedProduct,
                    }).catch(err => console.error('[AdminController.generateManualLicense] Trial email error:', err.message));
                }
                else {
                    EmailService.sendPurchaseConfirmationEmail({
                        email: String(email).trim().toLowerCase(),
                        name: name ? String(name).trim() : undefined,
                        licenseKey: license.licenseKey,
                        planType: String(planType),
                        maxDevices: resolvedSeats,
                        expiresAt: license.expiresAt,
                        productType: resolvedProduct,
                    }).catch(err => console.error('[AdminController.generateManualLicense] Purchase email error:', err.message));
                }
            }
            await dbPool.execute('INSERT INTO audit_logs (event_type, license_key, ip_address, details) VALUES (?, ?, ?, ?)', [
                'LICENSE_GENERATED_BY_ADMIN',
                license.licenseKey,
                req.ip || null,
                JSON.stringify({ email, productType: resolvedProduct, planType, maxDevices: resolvedSeats, sendEmail: Boolean(sendEmail) })
            ]).catch(() => null);
            let fullLicenseRow = null;
            try {
                const [rows] = await dbPool.execute(`SELECT l.id, l.license_key, COALESCE(l.product_type, 'suite') as product_type, l.plan_type, l.status,
                  l.max_activations, l.activations_count, l.issued_at, l.expires_at, l.revoked_at, l.revocation_reason,
                  c.id as customer_id, c.email as customer_email, c.name as customer_name
           FROM licenses l
           JOIN customers c ON l.customer_id = c.id
           WHERE l.license_key = ?
           LIMIT 1`, [license.licenseKey]);
                if (rows.length > 0)
                    fullLicenseRow = rows[0];
            }
            catch {
                // Ignore if running in memory fallback mode
            }
            res.status(201).json({
                success: true,
                message: 'License key generated successfully.',
                deepLinks,
                license: {
                    id: fullLicenseRow?.id || `lic_${Date.now()}`,
                    license_key: license.licenseKey,
                    product_type: fullLicenseRow?.product_type || resolvedProduct,
                    plan_type: fullLicenseRow?.plan_type || planType,
                    status: fullLicenseRow?.status || 'active',
                    max_activations: fullLicenseRow?.max_activations ?? resolvedSeats,
                    activations_count: fullLicenseRow?.activations_count ?? 0,
                    issued_at: fullLicenseRow?.issued_at || new Date().toISOString(),
                    expires_at: fullLicenseRow?.expires_at ?? (license.expiresAt ? license.expiresAt.toISOString() : null),
                    revoked_at: fullLicenseRow?.revoked_at ?? null,
                    revocation_reason: fullLicenseRow?.revocation_reason ?? null,
                    customer_id: fullLicenseRow?.customer_id || 'cust_direct',
                    customer_email: fullLicenseRow?.customer_email || email.toLowerCase().trim(),
                    customer_name: fullLicenseRow?.customer_name || name || 'Direct License Customer',
                    includes_relay: includesRelay,
                    activation_deep_link: deepLinks.primaryCustomUrl,
                    activation_universal_link: deepLinks.primaryUniversalUrl,
                    ...license,
                    productType: resolvedProduct,
                    planType,
                    includesRelay,
                },
            });
        }
        catch (err) {
            console.error('[AdminController.generateManualLicense] Error:', err);
            res.status(500).json({ error: err.message });
        }
    }
    /**
     * PATCH /api/v1/admin/licenses/:id
     */
    static async updateLicense(req, res) {
        try {
            const rawParam = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
            const idOrKey = String(rawParam || req.body?.licenseKey || '').trim();
            if (!idOrKey) {
                res.status(400).json({ success: false, error: 'License ID or key is required.' });
                return;
            }
            const { productType, planType, maxDevices, status, expiresDays, clearExpiry, revocationReason } = req.body;
            let expiresAt = undefined;
            if (clearExpiry === true) {
                expiresAt = null;
            }
            else if (expiresDays !== undefined && expiresDays !== null) {
                const d = new Date();
                d.setDate(d.getDate() + Number(expiresDays));
                expiresAt = d;
            }
            const result = await LicenseService.updateLicense(idOrKey, {
                productType,
                planType,
                maxDevices: maxDevices !== undefined ? parseInt(String(maxDevices), 10) : undefined,
                status,
                expiresAt,
                revocationReason,
            });
            if (!result.success) {
                res.status(404).json(result);
                return;
            }
            await dbPool.execute('INSERT INTO audit_logs (event_type, license_key, ip_address, details) VALUES (?, ?, ?, ?)', [
                'LICENSE_UPDATED_BY_ADMIN',
                result.license?.license_key || idOrKey,
                req.ip || null,
                JSON.stringify({ productType, planType, maxDevices, status, expiresDays, clearExpiry })
            ]).catch(() => null);
            res.status(200).json(result);
        }
        catch (err) {
            console.error('[AdminController.updateLicense] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * POST /api/v1/admin/licenses/:id/extend
     */
    static async extendLicense(req, res) {
        try {
            const rawParam = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
            const idOrKey = String(rawParam || req.body?.licenseKey || '').trim();
            const days = parseInt(String(req.body.days ?? 30), 10);
            if (!idOrKey || !Number.isFinite(days) || days <= 0) {
                res.status(400).json({ success: false, error: 'Valid license ID/key and positive days count are required.' });
                return;
            }
            const result = await LicenseService.extendLicense(idOrKey, days);
            if (!result.success) {
                res.status(404).json(result);
                return;
            }
            await dbPool.execute('INSERT INTO audit_logs (event_type, license_key, ip_address, details) VALUES (?, ?, ?, ?)', ['LICENSE_EXTENDED_BY_ADMIN', idOrKey, req.ip || null, JSON.stringify({ days, expiresAt: result.expiresAt })]).catch(() => null);
            res.status(200).json(result);
        }
        catch (err) {
            console.error('[AdminController.extendLicense] Error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * POST /api/v1/admin/licenses/:id/reactivate
     */
    static async reactivateLicense(req, res) {
        try {
            const rawParam = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
            const idOrKey = String(rawParam || req.body?.licenseKey || '').trim();
            if (!idOrKey) {
                res.status(400).json({ success: false, error: 'License ID or key is required.' });
                return;
            }
            const result = await LicenseService.updateLicense(idOrKey, { status: 'active', revocationReason: null });
            if (!result.success) {
                res.status(404).json(result);
                return;
            }
            await dbPool.execute('INSERT INTO audit_logs (event_type, license_key, ip_address, details) VALUES (?, ?, ?, ?)', ['LICENSE_REACTIVATED_BY_ADMIN', result.license?.license_key || idOrKey, req.ip || null, JSON.stringify({})]).catch(() => null);
            res.status(200).json({ success: true, message: 'License reactivated successfully.', license: result.license });
        }
        catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * DELETE /api/v1/admin/licenses/:id
     */
    static async deleteLicense(req, res) {
        try {
            const rawParam = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
            const idOrKey = String(rawParam || '').trim();
            if (!idOrKey) {
                res.status(400).json({ success: false, error: 'License ID or key is required.' });
                return;
            }
            const result = await LicenseService.deleteLicense(idOrKey);
            if (!result.success) {
                res.status(404).json(result);
                return;
            }
            await dbPool.execute('INSERT INTO audit_logs (event_type, license_key, ip_address, details) VALUES (?, ?, ?, ?)', ['LICENSE_DELETED_BY_ADMIN', result.licenseKey || idOrKey, req.ip || null, JSON.stringify({})]).catch(() => null);
            res.status(200).json(result);
        }
        catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * POST /api/v1/admin/licenses/revoke
     */
    static async revokeLicense(req, res) {
        try {
            const { licenseKey, reason } = req.body;
            if (!licenseKey) {
                res.status(400).json({ error: 'licenseKey is required.' });
                return;
            }
            const success = await LicenseService.revokeLicense(licenseKey, reason || 'Revoked by admin');
            res.status(200).json({ success, message: success ? 'License revoked.' : 'License not found.' });
        }
        catch (err) {
            res.status(500).json({ error: err.message });
        }
    }
    /**
     * GET /api/v1/admin/stats (Legacy endpoint kept for compatibility)
     */
    static async getStats(_req, res) {
        try {
            const [totalLic] = await dbPool.execute('SELECT COUNT(*) as count FROM licenses');
            const [activeLic] = await dbPool.execute('SELECT COUNT(*) as count FROM licenses WHERE status = "active"');
            const [activeDev] = await dbPool.execute('SELECT COUNT(*) as count FROM license_activations WHERE is_active = TRUE');
            const [customers] = await dbPool.execute('SELECT COUNT(*) as count FROM customers');
            res.status(200).json({
                totalLicenses: totalLic[0].count,
                activeLicenses: activeLic[0].count,
                activeDevices: activeDev[0].count,
                totalCustomers: customers[0].count,
            });
        }
        catch (err) {
            res.status(500).json({ error: err.message });
        }
    }
    /**
     * GET /api/v1/admin/config
     * Live licensing backend configuration & capabilities for Purrfect Pal Studio Admin App.
     */
    static async getAdminConfig(_req, res) {
        try {
            let dbConnected = false;
            try {
                await dbPool.execute('SELECT 1');
                dbConnected = true;
            }
            catch {
                dbConnected = false;
            }
            res.status(200).json({
                success: true,
                config: {
                    appBaseUrl: config.appBaseUrl,
                    nodeEnv: config.nodeEnv,
                    dbConnected,
                    stripeConfigured: Boolean(config.stripe.secretKey && config.stripe.secretKey.length > 10),
                    smtpConfigured: Boolean(config.email.host && config.email.user),
                    ed25519KeyConfigured: Boolean(config.crypto.publicKey && config.crypto.publicKey.length > 10),
                    relayEdgeEnabled: config.relay.edgeEnabled,
                    appleReviewEnabled: AppleReviewSecurity.isEnabled(),
                    appleReviewStrictIp: config.appleReview.strictIp,
                    supportedProducts: ['suite', 'player', 'dm', 'remote', 'kine', 'editor'],
                    supportedPlans: ['monthly', 'annual', 'lifetime', 'family', 'trial', 'proplus_monthly', 'proplus_annual'],
                    playerPricing: {
                        currency: 'AUD',
                        monthly: 'A$5.99',
                        annual: 'A$52.99',
                        defaultDevices: 3,
                    },
                    remotePlayPricing: {
                        currency: 'USD',
                        // Direct website prices (used by Android, Windows & Web checkout — lower than Apple IAP)
                        monthly: '$4.99',
                        annual: '$39.99',
                        lifetime: '$69.99',
                        family: '$119.99',
                        proPlusMonthly: '$5.99',
                        proPlusAnnual: '$49.99',
                        websiteDirectPricing: {
                            monthly: '$4.99',
                            annual: '$39.99',
                            lifetime: '$69.99',
                            family: '$119.99',
                            proPlusMonthly: '$5.99',
                            proPlusAnnual: '$49.99',
                        },
                        appleInAppPurchasePricing: {
                            monthly: '$5.99',
                            annual: '$49.99',
                            lifetime: '$89.99',
                            proPlusMonthly: '$7.99',
                            proPlusAnnual: '$64.99',
                        },
                        purchaseChannelRouting: {
                            apple: 'apple_iap',
                            android: 'website_redirect',
                            windows: 'website_redirect',
                        },
                        appleIAPSurchargeNote: 'Apple In-App Purchase carries a higher charge than purchasing directly on ravn.purrfectpal.studio due to App Store fees. Non-Apple devices redirect directly to the website.',
                        defaultDevices: 2,
                        totalSkins: 200,
                        freeSkins: 20,
                        proSkins: 180,
                        deepLinkScheme: 'ravnremote://activate',
                        universalLinkBase: `${config.appBaseUrl}/open/remote/activate`,
                        appleIAPFeaturePacks: {
                            creatorStudio: { productId: 'Purrfect-pal-studio.Ravn-remote-play.pack.creator', price: '$7.99', websiteDirectPrice: '$5.49' },
                            duoHolo: { productId: 'Purrfect-pal-studio.Ravn-remote-play.pack.duoholo', price: '$5.99', websiteDirectPrice: '$3.99' },
                            smartControls: { productId: 'Purrfect-pal-studio.Ravn-remote-play.pack.smartcontrols', price: '$6.99', websiteDirectPrice: '$4.99' },
                            couchCoOp: { productId: 'Purrfect-pal-studio.Ravn-remote-play.pack.couchcoop', price: '$4.99', websiteDirectPrice: '$3.49' },
                            relayTopUp100GB: { productId: 'Purrfect-pal-studio.Ravn-remote-play.relay.topup100gb', price: '$2.99', websiteDirectPrice: '$1.99' },
                        },
                    },
                    serverVersion: '2.7.0',
                },
            });
        }
        catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * GET /api/v1/admin/apple-review/status
     * Returns live Apple App Store Review license security configuration, active seats, and audit events.
     */
    static async getAppleReviewStatus(_req, res) {
        try {
            const snapshot = AppleReviewSecurity.getStatusSnapshot();
            const reviewKey = AppleReviewSecurity.getReviewLicenseKey();
            let activeDevices = [];
            try {
                const details = await LicenseService.getLicenseDetails(reviewKey, AppleReviewSecurity.getReviewEmail());
                if (details?.found && Array.isArray(details.activeDevices)) {
                    activeDevices = details.activeDevices;
                }
            }
            catch {
                // Non-blocking when DB is offline
            }
            res.status(200).json({
                success: true,
                appleReview: {
                    ...snapshot,
                    activeDevicesCount: activeDevices.length,
                    activeDevices,
                },
            });
        }
        catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * POST /api/v1/admin/apple-review/toggle
     * Live master kill-switch for the Apple App Store Review license (also updates DB status).
     */
    static async toggleAppleReviewAccess(req, res) {
        try {
            const { enabled, reason } = req.body || {};
            if (typeof enabled !== 'boolean') {
                res.status(400).json({ success: false, error: 'Boolean field "enabled" is required.' });
                return;
            }
            AppleReviewSecurity.setEnabled(enabled);
            const reviewKey = AppleReviewSecurity.getReviewLicenseKey();
            try {
                if (enabled) {
                    await dbPool.execute(`UPDATE licenses SET status = 'active', revoked_at = NULL, revocation_reason = NULL WHERE license_key = ?`, [reviewKey]);
                }
                else {
                    await dbPool.execute(`UPDATE licenses SET status = 'revoked', revoked_at = CURRENT_TIMESTAMP, revocation_reason = ? WHERE license_key = ?`, [reason || 'Apple App Store Review window closed by administrator', reviewKey]);
                }
                await dbPool.execute(`INSERT INTO audit_logs (event_type, license_key, details) VALUES (?, ?, ?)`, [
                    enabled ? 'APPLE_REVIEW_ENABLED' : 'APPLE_REVIEW_DISABLED',
                    reviewKey,
                    JSON.stringify({ enabled, reason: reason || null }),
                ]);
            }
            catch {
                // Runtime kill-switch still enforced even if DB is temporarily offline
            }
            res.status(200).json({
                success: true,
                enabled,
                message: enabled
                    ? 'Apple App Store Review test license ENABLED (restricted to official Apple App Review systems).'
                    : 'Apple App Store Review test license DISABLED immediately across all endpoints.',
                appleReview: AppleReviewSecurity.getStatusSnapshot(),
            });
        }
        catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    }
    /**
     * POST /api/v1/admin/apple-review/reset-devices
     * Clears all device activations bound to the Apple App Store Review license for fresh review rounds.
     */
    static async resetAppleReviewDevices(_req, res) {
        try {
            const reviewKey = AppleReviewSecurity.getReviewLicenseKey();
            let cleared = 0;
            try {
                const [rows] = await dbPool.execute(`SELECT id FROM licenses WHERE license_key = ? LIMIT 1`, [reviewKey]);
                if (rows.length > 0) {
                    const [upd] = await dbPool.execute(`UPDATE license_activations SET is_active = FALSE WHERE license_id = ? AND is_active = TRUE`, [rows[0].id]);
                    cleared = upd.affectedRows || 0;
                    await dbPool.execute(`UPDATE licenses SET activations_count = 0 WHERE id = ?`, [rows[0].id]);
                }
            }
            catch {
                // Fallback: clear via LicenseService if in memory mode
                const details = await LicenseService.getLicenseDetails(reviewKey, AppleReviewSecurity.getReviewEmail()).catch(() => null);
                if (details?.found && Array.isArray(details.activeDevices)) {
                    for (const d of details.activeDevices) {
                        await LicenseService.deactivateLicense(reviewKey, d.device_id).catch(() => null);
                        cleared++;
                    }
                }
            }
            res.status(200).json({
                success: true,
                clearedDevices: cleared,
                message: `Cleared ${cleared} device activation(s) from the Apple App Store Review license.`,
            });
        }
        catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    }
}
