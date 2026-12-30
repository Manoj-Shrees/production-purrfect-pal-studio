import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { DeepLinkService } from './deepLinkService.js';
export class EmailService {
    static transporter = null;
    /**
     * Initializes or retrieves the nodemailer SMTP transporter
     */
    static getTransporter() {
        if (this.transporter) {
            return this.transporter;
        }
        const { host, port, secure, user, pass } = config.email;
        if (!user || !pass) {
            console.warn('[EmailService] SMTP credentials not fully configured (EMAIL_USER or EMAIL_PASS missing). Emails will be logged to console.');
            return null;
        }
        try {
            this.transporter = nodemailer.createTransport({
                host,
                port,
                secure, // true for 465 (SSL), false for 587 (TLS)
                auth: {
                    user,
                    pass,
                },
                tls: {
                    rejectUnauthorized: false,
                },
            });
            return this.transporter;
        }
        catch (err) {
            console.error('[EmailService] Failed to initialize nodemailer transporter:', err.message);
            return null;
        }
    }
    static resolveProductEmailMeta(productType) {
        switch ((productType || 'dm').toLowerCase()) {
            case 'remote':
                return {
                    appName: 'RAVN Remote Play',
                    tagline: 'Neural 4K, 120 fps Frame Gen & HDR10 MetalFX streaming for PS5, PS4, Xbox, Moonlight PC & Cloud',
                    scheme: 'ravnremote',
                    ctaLabel: '🎮 1-Click Activate in RAVN Remote Play',
                    featuresLine: 'Apple Neural 4K, 120 fps Frame Gen, HDR10 MetalFX, all 200 animated skins (20 free + 180 Pro), 18 Pro layouts, Clip Trim Studio, iPhone Duo Holo/Outer FX & Go Live',
                    trialHighlight1Label: 'Streaming Engine',
                    trialHighlight1Value: 'Neural 4K • 120 fps Frame Gen • HDR10',
                    trialHighlight2Label: 'Skins & Layouts',
                    trialHighlight2Value: '200 Animated Skins • 18 Pro Layouts',
                    trialHighlight3Value: 'PS5/Xbox/PC, Clip Editor, Duo Holo FX & Go Live',
                };
            case 'player':
                return {
                    appName: 'RAVN Player Pro',
                    tagline: '8K 120FPS ProRes, Rec.2020 HDR10+ & Spatial VR Cinema for Apple Silicon',
                    scheme: 'ravn-player',
                    ctaLabel: '🎬 1-Click Activate in RAVN Player Pro',
                    featuresLine: '8K 120FPS Metal playback, Rec.2020 HDR10+, VisionOS 3D SBS Cinema & Dolby Atmos 7.1',
                    trialHighlight1Label: 'Playback Engine',
                    trialHighlight1Value: '8K 120FPS Zero-Copy Metal',
                    trialHighlight2Label: 'Cinema Audio & VR',
                    trialHighlight2Value: 'Dolby Atmos 7.1 • VisionOS SBS',
                    trialHighlight3Value: 'ProRes 4444 XQ, HDR10+ & 10-Band EQ',
                };
            case 'suite':
                return {
                    appName: 'RAVN Ecosystem VIP',
                    tagline: 'All-in-one access across RAVN Player Pro, Download Manager Turbo & Remote Play',
                    scheme: 'ravn',
                    ctaLabel: '⚡️ 1-Click Activate RAVN Suite',
                    featuresLine: 'RAVN Player Pro 8K, Download Manager Turbo 48-Stream & RAVN Remote Play 4K HDR',
                    trialHighlight1Label: 'Access Scope',
                    trialHighlight1Value: 'Full RAVN Ecosystem',
                    trialHighlight2Label: 'Cryptography',
                    trialHighlight2Value: 'Ed25519 Offline Verified',
                    trialHighlight3Value: 'Player Pro, DM Turbo & Remote Play',
                };
            default:
                return {
                    appName: 'RAVN Download Manager',
                    tagline: 'Your high-speed gigabit download accelerator is ready for macOS',
                    scheme: 'ravn',
                    ctaLabel: '⚡️ 1-Click Activate in Ravn for Mac',
                    featuresLine: '48-segment downloads, Turbo Boost Channel Bonding, VR converter, Media Studio & theme studio',
                    trialHighlight1Label: 'Max Speed',
                    trialHighlight1Value: '80 MB/s (Pro Preview)',
                    trialHighlight2Label: 'Parallel Segments',
                    trialHighlight2Value: '16 Connections / File',
                    trialHighlight3Value: 'Media Studio, VR 3D, HLS Sniffer',
                };
        }
    }
    /**
     * Formats human-readable plan name
     */
    static formatPlanName(planType) {
        switch (planType?.toLowerCase()) {
            case 'proplus_annual':
                return 'Ravn Pro+ 5G Relay Annual';
            case 'proplus_monthly':
                return 'Ravn Pro+ 5G Relay Monthly';
            case 'annual':
            case 'pro_annual':
                return 'Ravn Pro Annual';
            case 'lifetime':
            case 'ultra_lifetime':
                return 'Ravn Pro Lifetime';
            case 'family':
            case 'family_pass':
                return 'Ravn Family & Team Pass (5 Devices)';
            case 'seat_addon':
                return 'Ravn Extra Device Seat Add-on (+1 Seat)';
            case 'trial':
                return 'Ravn 7-Day Free Trial';
            case 'monthly':
            case 'pro_monthly':
            default:
                return 'Ravn Pro Monthly';
        }
    }
    /**
     * Returns a plan tier badge styling & text
     */
    static getPlanBadgeInfo(planType) {
        switch (planType?.toLowerCase()) {
            case 'proplus_annual':
                return { label: '📡 PRO+ 5G RELAY ANNUAL', bg: 'rgba(16, 185, 129, 0.18)', color: '#34d399', border: 'rgba(16, 185, 129, 0.4)' };
            case 'proplus_monthly':
                return { label: '📡 PRO+ 5G RELAY MONTHLY', bg: 'rgba(34, 211, 238, 0.18)', color: '#22d3ee', border: 'rgba(34, 211, 238, 0.4)' };
            case 'lifetime':
            case 'ultra_lifetime':
                return { label: '👑 PRO LIFETIME', bg: 'rgba(168, 85, 247, 0.18)', color: '#c084fc', border: 'rgba(168, 85, 247, 0.35)' };
            case 'family':
            case 'family_pass':
                return { label: '👨‍👩‍👧‍👦 FAMILY FLEET (5 SEATS)', bg: 'rgba(236, 72, 153, 0.18)', color: '#f472b6', border: 'rgba(236, 72, 153, 0.35)' };
            case 'annual':
            case 'pro_annual':
                return { label: '⚡ ANNUAL PRO (BESTSELLER)', bg: 'rgba(16, 185, 129, 0.18)', color: '#34d399', border: 'rgba(16, 185, 129, 0.35)' };
            case 'trial':
                return { label: '⏱️ 7-DAY FREE TRIAL', bg: 'rgba(56, 189, 248, 0.18)', color: '#38bdf8', border: 'rgba(56, 189, 248, 0.35)' };
            case 'monthly':
            case 'pro_monthly':
            default:
                return { label: '🚀 PRO MONTHLY', bg: 'rgba(99, 102, 241, 0.18)', color: '#818cf8', border: 'rgba(99, 102, 241, 0.35)' };
        }
    }
    static resolveProductDownloadUrl(productType) {
        switch ((productType || 'dm').toLowerCase()) {
            case 'remote':
                return `${config.appBaseUrl}/downloads/macos/Ravn%20RP/Ravn-RP-Universal.dmg`;
            case 'player':
                return `${config.appBaseUrl}/downloads/macos/Ravn%20VP/Ravn-VP-Universal.dmg`;
            case 'dm':
            case 'suite':
            default:
                return `${config.appBaseUrl}/downloads/macos/Ravn%20DM/Ravn-Universal.dmg`;
        }
    }
    /**
     * Sends a receipt and cryptographic license delivery email after a successful purchase
     */
    static async sendPurchaseConfirmationEmail(options) {
        const { email, name, licenseKey, planType, maxDevices, expiresAt, amountPaid, productType } = options;
        const recipientName = name || 'Ravn Creator';
        const meta = this.resolveProductEmailMeta(productType);
        const readablePlan = `${meta.appName} — ${this.formatPlanName(planType)}`;
        const badge = this.getPlanBadgeInfo(planType);
        const expiryText = expiresAt
            ? new Date(expiresAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
            : 'Lifetime Pass (Never Expires)';
        const isRemote = (productType || '').toLowerCase() === 'remote';
        const downloadUrl = this.resolveProductDownloadUrl(productType);
        const portalUrl = `${config.appBaseUrl}/activate${productType ? `?product=${encodeURIComponent(productType)}` : ''}`;
        const manageUrl = `${config.appBaseUrl}/license?tab=manage`;
        const linkBundle = DeepLinkService.buildActivationLinks({
            productType: productType || 'dm',
            licenseKey,
            email,
        });
        // Use HTTPS Universal Link in emails so Apple Mail, Gmail & Outlook never strip the 1-click button
        const deepLinkUrl = linkBundle.primaryUniversalUrl;
        const seatUnit = isRemote ? 'Apple Device(s)' : 'Mac(s)';
        const installStepHtml = isRemote
            ? `<strong>Open RAVN Remote Play on your Apple Device:</strong> Install on iPhone, iPad, Mac, Apple TV, or Apple Vision Pro.`
            : `<strong>Open ${meta.appName} on your Mac:</strong> Native Apple Silicon &amp; Intel universal application.`;
        const primarySecondaryBtnHtml = isRemote
            ? `<a href="${manageUrl}" class="btn-secondary">⚙️ Manage Seats &amp; Relay</a>`
            : `<a href="${downloadUrl}" class="btn-secondary">📥 Download ${meta.appName}</a>`;
        const htmlContent = `
<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta http-equiv="x-ua-compatible" content="ie=edge">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Ravn License Key &amp; Order Confirmation</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style>
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
    body { margin: 0; padding: 0; width: 100% !important; background-color: #07090e; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #e2e8f0; }
    .wrapper { width: 100%; table-layout: fixed; background-color: #07090e; padding-top: 30px; padding-bottom: 50px; }
    .main-table { max-width: 620px; margin: 0 auto; background-color: #0d121f; border-radius: 20px; overflow: hidden; border: 1px solid #1e293b; box-shadow: 0 25px 60px rgba(0, 0, 0, 0.7); }
    .header-td { background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #312e81 100%); padding: 44px 36px 36px; text-align: center; border-bottom: 1px solid rgba(99, 102, 241, 0.25); }
    .logo-container { display: inline-block; padding: 12px 24px; background: rgba(0, 0, 0, 0.45); border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 50px; margin-bottom: 16px; }
    .logo-text { font-size: 22px; font-weight: 900; color: #ffffff; letter-spacing: -0.5px; }
    .header-title { font-size: 24px; font-weight: 800; color: #ffffff; margin: 0 0 8px; letter-spacing: -0.4px; }
    .header-sub { font-size: 14px; color: #cbd5e1; margin: 0; line-height: 1.5; }
    .content-td { padding: 36px 36px 20px; }
    .greeting { font-size: 19px; font-weight: 700; color: #ffffff; margin-bottom: 14px; }
    .lead-text { font-size: 14.5px; color: #94a3b8; line-height: 1.65; margin-bottom: 28px; }
    
    /* Key Vault Box */
    .vault-card { background: linear-gradient(180deg, #101726 0%, #080c14 100%); border: 1px solid #2563eb; border-radius: 16px; padding: 26px 22px; text-align: center; margin-bottom: 30px; box-shadow: 0 0 35px rgba(37, 99, 235, 0.15); }
    .vault-tag { font-size: 11px; font-weight: 800; color: #38bdf8; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 12px; }
    .key-display { font-family: 'SF Mono', Monaco, Menlo, 'Courier New', monospace; font-size: 18px; font-weight: 900; color: #38bdf8; background: #030712; padding: 16px 20px; border-radius: 10px; border: 1px dashed #38bdf8; letter-spacing: 1px; word-break: break-all; margin-bottom: 16px; }
    
    /* 1-Click Action Button */
    .btn-deep-link { display: block; background: linear-gradient(135deg, #38bdf8 0%, #6366f1 100%); color: #ffffff !important; text-decoration: none; padding: 15px 28px; border-radius: 12px; font-weight: 800; font-size: 15px; text-align: center; box-shadow: 0 10px 25px rgba(99, 102, 241, 0.4); margin-bottom: 8px; }
    .btn-secondary { display: inline-block; background: #1e293b; color: #e2e8f0 !important; text-decoration: none; padding: 12px 22px; border-radius: 10px; font-weight: 700; font-size: 13.5px; border: 1px solid #334155; }
    
    /* Specs Table */
    .specs-table { width: 100%; border-collapse: collapse; margin-bottom: 30px; background: #090e1a; border-radius: 14px; overflow: hidden; border: 1px solid #1e293b; }
    .specs-table td { padding: 13px 18px; font-size: 13.5px; border-bottom: 1px solid #151e2e; }
    .specs-table tr:last-child td { border-bottom: none; }
    .spec-label { color: #64748b; font-weight: 600; width: 42%; }
    .spec-value { color: #f8fafc; font-weight: 700; text-align: right; }
    
    /* Step Cards */
    .step-box { background: #090e1a; border: 1px solid #1e293b; border-radius: 14px; padding: 22px; margin-bottom: 30px; }
    .step-title { font-size: 14px; font-weight: 800; color: #ffffff; margin-bottom: 14px; }
    .step-item { display: flex; align-items: flex-start; margin-bottom: 12px; font-size: 13px; color: #cbd5e1; line-height: 1.55; }
    .step-num { display: inline-block; width: 22px; height: 22px; line-height: 22px; border-radius: 50%; background: #6366f1; color: #ffffff; font-weight: 800; text-align: center; font-size: 11px; margin-right: 12px; flex-shrink: 0; }
    
    /* Footer */
    .footer-td { background-color: #060910; padding: 30px 36px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #1e293b; line-height: 1.6; }
    .footer-link { color: #818cf8; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <div class="wrapper">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td align="center">
          <table role="presentation" class="main-table" width="100%" cellpadding="0" cellspacing="0" border="0">
            
            <!-- ── HERO HEADER ── -->
            <tr>
              <td class="header-td">
                <div class="logo-container">
                  <span class="logo-text">⚡️ RAVN</span>
                </div>
                <h1 class="header-title">License Key &amp; Order Receipt</h1>
                <p class="header-sub">${meta.tagline}</p>
              </td>
            </tr>

            <!-- ── CONTENT BODY ── -->
            <tr>
              <td class="content-td">
                <div class="greeting">Hi ${recipientName},</div>
                <div class="lead-text">
                  Thank you for your purchase! Your official cryptographic Ed25519 license key for <strong>${readablePlan}</strong> has been generated and securely registered to your email.
                </div>

                <!-- ── KEY VAULT CARD ── -->
                <div class="vault-card">
                  <div class="vault-tag">🔑 Your Cryptographic License Key</div>
                  <div class="key-display">${licenseKey}</div>
                  
                  <a href="${deepLinkUrl}" class="btn-deep-link">
                    ${meta.ctaLabel}
                  </a>
                  <div style="font-size: 11.5px; color: #64748b; margin-top: 8px;">
                    Opens ${meta.appName} and imports your Ed25519 license instantly.
                  </div>
                </div>

                <!-- ── SPECIFICATIONS TABLE ── -->
                <table class="specs-table" role="presentation">
                  <tr>
                    <td class="spec-label">Plan Tier</td>
                    <td class="spec-value">
                      <span style="display: inline-block; padding: 3px 10px; border-radius: 20px; font-size: 11px; font-weight: 800; background: ${badge.bg}; color: ${badge.color}; border: 1px solid ${badge.border};">
                        ${badge.label}
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td class="spec-label">Devices Allowed</td>
                    <td class="spec-value">${maxDevices} Device Seat${maxDevices > 1 ? 's' : ''}</td>
                  </tr>
                  <tr>
                    <td class="spec-label">Licensed Email</td>
                    <td class="spec-value">${email}</td>
                  </tr>
                  <tr>
                    <td class="spec-label">Access Duration</td>
                    <td class="spec-value">${expiryText}</td>
                  </tr>
                  ${amountPaid ? `<tr><td class="spec-label">Amount Billed</td><td class="spec-value" style="color: #34d399;">${amountPaid}</td></tr>` : ''}
                  <tr>
                    <td class="spec-label">Cryptography</td>
                    <td class="spec-value" style="font-size: 12px; color: #94a3b8;">Curve25519 / Ed25519 Asymmetric</td>
                  </tr>
                </table>

                <!-- ── 3-STEP QUICK START ── -->
                <div class="step-box">
                  <div class="step-title">🚀 Quick Start Guide (3 Easy Steps)</div>
                  
                  <div class="step-item">
                    <span class="step-num">1</span>
                    <div>${installStepHtml}</div>
                  </div>
                  
                  <div class="step-item">
                    <span class="step-num">2</span>
                    <div><strong>Open &amp; Activate:</strong> Click the "1-Click Activate" button above or paste your key into the Ravn app sidebar.</div>
                  </div>
                  
                  <div class="step-item" style="margin-bottom: 0;">
                    <span class="step-num">3</span>
                    <div><strong>Enjoy Pro Power:</strong> Unlock ${meta.featuresLine}.</div>
                  </div>
                </div>

                <!-- ── DOWNLOAD & PORTAL CTAS ── -->
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom: 20px;">
                  <tr>
                    <td align="center" style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
                      ${primarySecondaryBtnHtml}
                      <a href="${portalUrl}" class="btn-secondary">
                        🌐 Activate &amp; Manage Seats
                      </a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- ── FOOTER ── -->
            <tr>
              <td class="footer-td">
                <p style="margin: 0 0 10px;">
                  Need assistance or have feedback? Contact us at <a href="mailto:support@purrfectpal.studio" class="footer-link">support@purrfectpal.studio</a>
                </p>
                <p style="margin: 0; font-size: 11.5px; color: #475569;">
                  © ${new Date().getFullYear()} Ravn by Purrfect Pal Studio. All rights reserved.<br>
                  You received this transactional email because you purchased a license for Ravn for macOS.
                </p>
              </td>
            </tr>

          </table>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>
    `;
        return this.sendMail({
            to: email,
            subject: `⚡️ Your Ravn License Key: ${readablePlan}`,
            html: htmlContent,
            text: `Hi ${recipientName},\n\nThank you for purchasing ${readablePlan}!\n\nYour Personal License Key:\n${licenseKey}\n\nSeats Allowed: ${maxDevices} ${seatUnit}\nDuration: ${expiryText}\n\n1-Click Activation:\n${deepLinkUrl}\n\nManage Devices in Web Portal:\n${portalUrl}\n\nEnjoy ${meta.appName}!\n— Ravn Team (support@purrfectpal.studio)`,
        });
    }
    /**
     * Sends a 7-day trial license email
     */
    static async sendTrialLicenseEmail(options) {
        const { email, name, licenseKey, expiresAt, productType } = options;
        const recipientName = name || 'Ravn Creator';
        const meta = this.resolveProductEmailMeta(productType);
        const expiryText = expiresAt
            ? new Date(expiresAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
            : '7 Days from Activation';
        const isRemote = (productType || '').toLowerCase() === 'remote';
        const downloadUrl = this.resolveProductDownloadUrl(productType);
        const portalUrl = `${config.appBaseUrl}/activate${productType ? `?product=${encodeURIComponent(productType)}` : ''}`;
        const manageUrl = `${config.appBaseUrl}/license?tab=manage`;
        const linkBundle = DeepLinkService.buildActivationLinks({
            productType: productType || 'dm',
            licenseKey,
            email,
        });
        // Use HTTPS Universal Link in emails so Apple Mail, Gmail & Outlook never strip the 1-click button
        const deepLinkUrl = linkBundle.primaryUniversalUrl;
        const trialCtaHtml = isRemote
            ? `<a href="${manageUrl}" class="btn-secondary">⚙️ Manage Seats &amp; Devices</a>`
            : `<a href="${downloadUrl}" class="btn-secondary">📥 Download ${meta.appName}</a>`;
        const htmlContent = `
<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta http-equiv="x-ua-compatible" content="ie=edge">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Ravn 7-Day Free Trial License</title>
  <style>
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
    body { margin: 0; padding: 0; width: 100% !important; background-color: #07090e; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #e2e8f0; }
    .wrapper { width: 100%; table-layout: fixed; background-color: #07090e; padding-top: 30px; padding-bottom: 50px; }
    .main-table { max-width: 620px; margin: 0 auto; background-color: #0d121f; border-radius: 20px; overflow: hidden; border: 1px solid #1e293b; box-shadow: 0 25px 60px rgba(0, 0, 0, 0.7); }
    .header-td { background: linear-gradient(135deg, #022c22 0%, #064e3b 50%, #047857 100%); padding: 44px 36px 36px; text-align: center; border-bottom: 1px solid rgba(16, 185, 129, 0.3); }
    .logo-container { display: inline-block; padding: 12px 24px; background: rgba(0, 0, 0, 0.45); border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 50px; margin-bottom: 16px; }
    .logo-text { font-size: 22px; font-weight: 900; color: #ffffff; letter-spacing: -0.5px; }
    .header-title { font-size: 24px; font-weight: 800; color: #ffffff; margin: 0 0 8px; letter-spacing: -0.4px; }
    .header-sub { font-size: 14px; color: #a7f3d0; margin: 0; line-height: 1.5; }
    .content-td { padding: 36px 36px 20px; }
    .greeting { font-size: 19px; font-weight: 700; color: #ffffff; margin-bottom: 14px; }
    .lead-text { font-size: 14.5px; color: #94a3b8; line-height: 1.65; margin-bottom: 28px; }
    
    /* Key Vault Box */
    .vault-card { background: linear-gradient(180deg, #091717 0%, #050d0e 100%); border: 1px solid #059669; border-radius: 16px; padding: 26px 22px; text-align: center; margin-bottom: 30px; box-shadow: 0 0 35px rgba(16, 185, 129, 0.15); }
    .vault-tag { font-size: 11px; font-weight: 800; color: #34d399; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 12px; }
    .key-display { font-family: 'SF Mono', Monaco, Menlo, 'Courier New', monospace; font-size: 18px; font-weight: 900; color: #34d399; background: #030712; padding: 16px 20px; border-radius: 10px; border: 1px dashed #10b981; letter-spacing: 1px; word-break: break-all; margin-bottom: 16px; }
    
    /* 1-Click Action Button */
    .btn-deep-link { display: block; background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: #ffffff !important; text-decoration: none; padding: 15px 28px; border-radius: 12px; font-weight: 800; font-size: 15px; text-align: center; box-shadow: 0 10px 25px rgba(16, 185, 129, 0.4); margin-bottom: 8px; }
    .btn-secondary { display: inline-block; background: #1e293b; color: #e2e8f0 !important; text-decoration: none; padding: 12px 22px; border-radius: 10px; font-weight: 700; font-size: 13.5px; border: 1px solid #334155; }
    
    /* Specs Table */
    .specs-table { width: 100%; border-collapse: collapse; margin-bottom: 30px; background: #090e1a; border-radius: 14px; overflow: hidden; border: 1px solid #1e293b; }
    .specs-table td { padding: 13px 18px; font-size: 13.5px; border-bottom: 1px solid #151e2e; }
    .specs-table tr:last-child td { border-bottom: none; }
    .spec-label { color: #64748b; font-weight: 600; width: 42%; }
    .spec-value { color: #f8fafc; font-weight: 700; text-align: right; }
    
    /* Footer */
    .footer-td { background-color: #060910; padding: 30px 36px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #1e293b; line-height: 1.6; }
    .footer-link { color: #34d399; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <div class="wrapper">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td align="center">
          <table role="presentation" class="main-table" width="100%" cellpadding="0" cellspacing="0" border="0">
            
            <!-- ── HERO HEADER ── -->
            <tr>
              <td class="header-td">
                <div class="logo-container">
                  <span class="logo-text">⚡️ RAVN</span>
                </div>
                <h1 class="header-title">7-Day Free Trial Activated</h1>
                <p class="header-sub">${meta.tagline}</p>
              </td>
            </tr>

            <!-- ── CONTENT BODY ── -->
            <tr>
              <td class="content-td">
                <div class="greeting">Hi ${recipientName},</div>
                <div class="lead-text">
                  Welcome to <strong>Ravn</strong>! Your 7-day full access trial license key has been minted and is ready to use on your Mac.
                </div>

                <!-- ── KEY VAULT CARD ── -->
                <div class="vault-card">
                  <div class="vault-tag">⏱️ Your 7-Day Trial License Key</div>
                  <div class="key-display">${licenseKey}</div>
                  
                  <a href="${deepLinkUrl}" class="btn-deep-link">
                    ${meta.ctaLabel}
                  </a>
                  <div style="font-size: 11.5px; color: #64748b; margin-top: 8px;">
                    Opens ${meta.appName} and activates your 7-day trial instantly.
                  </div>
                </div>

                <!-- ── SPECIFICATIONS TABLE ── -->
                <table class="specs-table" role="presentation">
                  <tr>
                    <td class="spec-label">Plan Tier</td>
                    <td class="spec-value">
                      <span style="display: inline-block; padding: 3px 10px; border-radius: 20px; font-size: 11px; font-weight: 800; background: rgba(16, 185, 129, 0.18); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.35);">
                        ⏱️ 7-DAY PRO TRIAL
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td class="spec-label">Trial Expiry</td>
                    <td class="spec-value">${expiryText}</td>
                  </tr>
                  <tr>
                    <td class="spec-label">${meta.trialHighlight1Label}</td>
                    <td class="spec-value" style="color: #34d399;">${meta.trialHighlight1Value}</td>
                  </tr>
                  <tr>
                    <td class="spec-label">${meta.trialHighlight2Label}</td>
                    <td class="spec-value">${meta.trialHighlight2Value}</td>
                  </tr>
                  <tr>
                    <td class="spec-label">Features Included</td>
                    <td class="spec-value" style="font-size: 12px; color: #cbd5e1;">${meta.trialHighlight3Value}</td>
                  </tr>
                </table>

                <!-- ── DOWNLOAD & PORTAL CTAS ── -->
                <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom: 20px;">
                  <tr>
                    <td align="center" style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
                      ${trialCtaHtml}
                      <a href="${portalUrl}" class="btn-secondary">
                        🌐 Web License Portal
                      </a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- ── FOOTER ── -->
            <tr>
              <td class="footer-td">
                <p style="margin: 0 0 10px;">
                  Questions or feedback? Reach us at <a href="mailto:support@purrfectpal.studio" class="footer-link">support@purrfectpal.studio</a>
                </p>
                <p style="margin: 0; font-size: 11.5px; color: #475569;">
                  © ${new Date().getFullYear()} Ravn by Purrfect Pal Studio. All rights reserved.<br>
                  You received this email because a 7-day trial was requested with this email address.
                </p>
              </td>
            </tr>

          </table>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>
    `;
        return this.sendMail({
            to: email,
            subject: `⚡️ Your ${meta.appName} 7-Day Free Trial License Key`,
            html: htmlContent,
            text: `Hi ${recipientName},\n\nWelcome to ${meta.appName}!\n\nYour 7-Day Free Trial License Key:\n${licenseKey}\n\nExpires: ${expiryText}\nIncludes: ${meta.featuresLine}.\n\n1-Click Activation:\n${deepLinkUrl}\n\nManage in Web Portal:\n${portalUrl}\n\nEnjoy!\n— Ravn Team (support@purrfectpal.studio)`,
        });
    }
    /**
     * Internal sender helper with error suppression
     */
    static async sendMail(options) {
        const transporter = this.getTransporter();
        if (!transporter) {
            console.log(`[EmailService - DRY RUN] To: ${options.to} | Subject: ${options.subject}`);
            return false;
        }
        try {
            const info = await transporter.sendMail({
                from: config.email.from,
                to: options.to,
                subject: options.subject,
                html: options.html,
                text: options.text,
            });
            console.log(`[EmailService] SUCCESS: Sent email to ${options.to} (MessageId: ${info.messageId})`);
            return true;
        }
        catch (err) {
            console.error(`[EmailService] ERROR sending email to ${options.to}:`, err.message);
            return false;
        }
    }
}
