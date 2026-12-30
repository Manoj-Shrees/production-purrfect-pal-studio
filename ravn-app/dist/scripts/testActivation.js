import { LicenseService } from '../services/licenseService.js';
import { CryptoService } from '../services/cryptoService.js';
import { LicenseController } from '../controllers/licenseController.js';
import { RelayController } from '../controllers/relayController.js';
import { AppleReviewSecurity, isAppleOfficialIp } from '../services/appleReviewSecurity.js';
import { StripeService } from '../services/stripeService.js';
import { DeepLinkService } from '../services/deepLinkService.js';
import { DeepLinkController } from '../controllers/deepLinkController.js';
import { DownloadController } from '../controllers/downloadController.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const results = [];
function assert(condition, message) {
    if (!condition) {
        throw new Error(`Assertion failed: ${message}`);
    }
}
async function runAllTests() {
    console.log('╔══════════════════════════════════════════════════════════════╗');
    console.log('║ 🧪 RAVN PRODUCT ACTIVATION & ECOSYSTEM SUITE TEST RUNNER    ║');
    console.log('╚══════════════════════════════════════════════════════════════╝\n');
    CryptoService.initialize();
    // ─────────────────────────────────────────────────────────────
    // TEST 1: Suite Activation (All Together Pass)
    // ─────────────────────────────────────────────────────────────
    try {
        const suiteKey = 'RAVN-2LBM-ZJ9Y-RJX9-96UK';
        const devId = 'TEST-MAC-SUITE-UUID-01';
        const devName = 'Studio M3 Max Workstation';
        const res = await LicenseService.activateLicense({
            licenseKey: suiteKey,
            email: '',
            deviceId: devId,
            deviceName: devName,
            osVersion: 'macOS 15.3',
            appVersion: '2.5.0'
        });
        assert(res.success === true, 'Suite activation must return success=true');
        assert(res.productType === 'suite', `Expected productType 'suite', got '${res.productType}'`);
        assert(Array.isArray(res.unlockedProducts), 'unlockedProducts must be an array');
        assert(res.unlockedProducts.includes('suite'), 'Suite must include suite');
        assert(res.unlockedProducts.includes('player'), 'Suite must unlock player');
        assert(res.unlockedProducts.includes('dm'), 'Suite must unlock dm');
        assert(res.unlockedProducts.includes('remote'), 'Suite must unlock remote');
        assert(res.unlockedProducts.includes('kine'), 'Suite must unlock kine');
        assert(res.unlockedProducts.includes('editor'), 'Suite must unlock editor');
        assert(!!res.token, 'Must return signed base64 token');
        assert(!!res.signature, 'Must return Ed25519 signature');
        assert(!!res.protocolUrls, 'Must return protocolUrls map');
        assert(res.protocolUrls.suite.startsWith('ravn://activate'), 'Protocol URL for suite must start with ravn://activate');
        assert(res.protocolUrls.player.startsWith('ravn-player://activate'), 'Protocol URL for player must start with ravn-player://activate');
        assert(res.protocolUrls.dm.startsWith('ravn-dm://activate'), 'Protocol URL for dm must start with ravn-dm://activate');
        assert(res.protocolUrls.remote.startsWith('ravnremote://activate'), 'Protocol URL for remote must start with ravnremote://activate');
        // Cryptographically verify token
        const tokenObj = JSON.parse(Buffer.from(res.token, 'base64').toString('utf8'));
        const isCryptoValid = CryptoService.verifySignature(tokenObj.payload, tokenObj.signature);
        assert(isCryptoValid, 'Ed25519 signature on the minted token must verify against public key');
        results.push({
            name: '1. RAVN Suite Activation (All-Together Pass)',
            passed: true,
            details: {
                productType: res.productType,
                unlockedCount: res.unlockedProducts.length,
                unlockedProducts: res.unlockedProducts,
                signatureVerified: isCryptoValid,
                protocolUrls: Object.keys(res.protocolUrls)
            }
        });
    }
    catch (err) {
        results.push({ name: '1. RAVN Suite Activation (All-Together Pass)', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 2: Player Pro Standalone Activation
    // ─────────────────────────────────────────────────────────────
    try {
        const playerKey = 'RAVN-PLAY-8KVR-PRO1-VIP9';
        const devId = 'TEST-MAC-PLAYER-UUID-01';
        const devName = 'Cinema 8K Mac Mini';
        const res = await LicenseService.activateLicense({
            licenseKey: playerKey,
            email: '',
            deviceId: devId,
            deviceName: devName,
            osVersion: 'macOS 15.3',
            appVersion: '2.5.0'
        });
        assert(res.success === true, 'Player Pro activation must return success=true');
        assert(res.productType === 'player', `Expected productType 'player', got '${res.productType}'`);
        assert(Array.isArray(res.unlockedProducts), 'unlockedProducts must be an array');
        assert(res.unlockedProducts.length === 1, `Player Pro must ONLY unlock 1 product, got ${res.unlockedProducts.length}`);
        assert(res.unlockedProducts[0] === 'player', 'Unlocked product must be player');
        assert(!res.unlockedProducts.includes('dm'), 'Player Pro must NOT unlock dm');
        assert(!res.unlockedProducts.includes('suite'), 'Player Pro must NOT unlock suite');
        const tokenObj = JSON.parse(Buffer.from(res.token, 'base64').toString('utf8'));
        const isCryptoValid = CryptoService.verifySignature(tokenObj.payload, tokenObj.signature);
        assert(isCryptoValid, 'Player Pro token signature must verify');
        results.push({
            name: '2. RAVN Player Pro Standalone Activation',
            passed: true,
            details: {
                productType: res.productType,
                unlockedProducts: res.unlockedProducts,
                isDmBlocked: !res.unlockedProducts.includes('dm'),
                signatureVerified: isCryptoValid
            }
        });
    }
    catch (err) {
        results.push({ name: '2. RAVN Player Pro Standalone Activation', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 3: Download Manager Turbo Standalone Activation
    // ─────────────────────────────────────────────────────────────
    try {
        const dmKey = 'RAVN-DM48-TURB-CHB7-PRO8';
        const devId = 'TEST-MAC-DM-UUID-01';
        const devName = 'Turbo Downloader Mac';
        const res = await LicenseService.activateLicense({
            licenseKey: dmKey,
            email: '',
            deviceId: devId,
            deviceName: devName,
            osVersion: 'macOS 15.3',
            appVersion: '2.5.0'
        });
        assert(res.success === true, 'DM Turbo activation must return success=true');
        assert(res.productType === 'dm', `Expected productType 'dm', got '${res.productType}'`);
        assert(Array.isArray(res.unlockedProducts), 'unlockedProducts must be an array');
        assert(res.unlockedProducts.length === 1, `DM Turbo must ONLY unlock 1 product, got ${res.unlockedProducts.length}`);
        assert(res.unlockedProducts[0] === 'dm', 'Unlocked product must be dm');
        assert(!res.unlockedProducts.includes('player'), 'DM Turbo must NOT unlock player');
        assert(!res.unlockedProducts.includes('suite'), 'DM Turbo must NOT unlock suite');
        const tokenObj = JSON.parse(Buffer.from(res.token, 'base64').toString('utf8'));
        const isCryptoValid = CryptoService.verifySignature(tokenObj.payload, tokenObj.signature);
        assert(isCryptoValid, 'DM Turbo token signature must verify');
        results.push({
            name: '3. RAVN Download Manager Turbo Standalone Activation',
            passed: true,
            details: {
                productType: res.productType,
                unlockedProducts: res.unlockedProducts,
                isPlayerBlocked: !res.unlockedProducts.includes('player'),
                signatureVerified: isCryptoValid
            }
        });
    }
    catch (err) {
        results.push({ name: '3. RAVN Download Manager Turbo Standalone Activation', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 4: Hardware Seat Limits & Enforcement
    // ─────────────────────────────────────────────────────────────
    try {
        const dmKey = 'RAVN-DM48-TURB-CHB7-PRO8'; // Max seats = 2
        // Seat 1 was activated in Test 3 ('TEST-MAC-DM-UUID-01')
        // Activate Seat 2
        const resSeat2 = await LicenseService.activateLicense({
            licenseKey: dmKey,
            email: '',
            deviceId: 'TEST-MAC-DM-UUID-02',
            deviceName: 'Office iMac'
        });
        assert(resSeat2.success === true, 'Seat 2 activation must succeed');
        // Attempt Seat 3 (exceeding maxDevices = 2)
        const resSeat3 = await LicenseService.activateLicense({
            licenseKey: dmKey,
            email: '',
            deviceId: 'TEST-MAC-DM-UUID-03-OVERLIMIT',
            deviceName: 'Rogue Laptop'
        });
        assert(resSeat3.success === false, 'Seat 3 activation must fail when limit is 2');
        assert(resSeat3.message.includes('Device seat limit reached'), `Message should mention seat limit reached: ${resSeat3.message}`);
        results.push({
            name: '4. Hardware Seat Limit Enforcement (2/2 Seats Max)',
            passed: true,
            details: {
                seat2Activated: resSeat2.success,
                seat3OverlimitBlocked: !resSeat3.success,
                rejectionMessage: resSeat3.message
            }
        });
    }
    catch (err) {
        results.push({ name: '4. Hardware Seat Limit Enforcement (2/2 Seats Max)', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 5: Idempotent Machine Re-activation
    // ─────────────────────────────────────────────────────────────
    try {
        const dmKey = 'RAVN-DM48-TURB-CHB7-PRO8';
        // Re-activate Seat 1 with same deviceId
        const resReactivate = await LicenseService.activateLicense({
            licenseKey: dmKey,
            email: '',
            deviceId: 'TEST-MAC-DM-UUID-01',
            deviceName: 'Turbo Downloader Mac (Updated)'
        });
        assert(resReactivate.success === true, 'Re-activating the same deviceId must succeed idempotently');
        results.push({
            name: '5. Machine Re-activation (Idempotent UUID Binding)',
            passed: true,
            details: {
                idempotentSuccess: resReactivate.success
            }
        });
    }
    catch (err) {
        results.push({ name: '5. Machine Re-activation (Idempotent UUID Binding)', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 6: Invalid License Key Rejection
    // ─────────────────────────────────────────────────────────────
    try {
        const fakeKey = 'RAVN-FAKE-0000-INVALID-9999';
        const resFake = await LicenseService.activateLicense({
            licenseKey: fakeKey,
            email: '',
            deviceId: 'TEST-MAC-FAKE-UUID',
            deviceName: 'Test Mac'
        });
        assert(resFake.success === false, 'Invalid license key must fail activation');
        assert(resFake.message.includes('Invalid license key'), `Message should indicate invalid key: ${resFake.message}`);
        results.push({
            name: '6. Invalid / Malformed License Key Rejection',
            passed: true,
            details: {
                rejected: !resFake.success,
                message: resFake.message
            }
        });
    }
    catch (err) {
        results.push({ name: '6. Invalid / Malformed License Key Rejection', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 7: License Deactivation & Seat Release
    // ─────────────────────────────────────────────────────────────
    try {
        const dmKey = 'RAVN-DM48-TURB-CHB7-PRO8';
        // Deactivate Seat 2
        const deactRes = await LicenseService.deactivateLicense(dmKey, 'TEST-MAC-DM-UUID-02');
        assert(deactRes.success === true, 'Deactivation of seat 2 must succeed');
        // Now Seat 3 should succeed since a seat was freed up
        const resSeat3Again = await LicenseService.activateLicense({
            licenseKey: dmKey,
            email: '',
            deviceId: 'TEST-MAC-DM-UUID-03-OVERLIMIT',
            deviceName: 'Replacement Laptop'
        });
        assert(resSeat3Again.success === true, 'After deactivating seat 2, new device must be able to activate');
        results.push({
            name: '7. Seat Deactivation & Dynamic Slot Recycling',
            passed: true,
            details: {
                deactivationSuccess: deactRes.success,
                newDeviceActivated: resSeat3Again.success
            }
        });
    }
    catch (err) {
        results.push({ name: '7. Seat Deactivation & Dynamic Slot Recycling', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 8: License Portal Lookup Endpoint
    // ─────────────────────────────────────────────────────────────
    try {
        const suiteKey = 'RAVN-2LBM-ZJ9Y-RJX9-96UK';
        const details = await LicenseService.getLicenseDetails(suiteKey);
        assert(details.found === true, 'License details must be found');
        assert(details.valid === true, 'License must be valid');
        assert(details.productType === 'suite', `Expected productType 'suite', got ${details.productType}`);
        assert(details.plan === 'lifetime', `Expected plan 'lifetime', got ${details.plan}`);
        assert(details.maxDevices === 5, `Expected 5 maxDevices for Keshar VIP, got ${details.maxDevices}`);
        assert(Array.isArray(details.activeDevices), 'activeDevices must be an array');
        assert(details.activeDevices.length >= 1, 'Should have at least 1 active device from earlier tests');
        results.push({
            name: '8. License Portal Metadata & Multi-Seat Lookup',
            passed: true,
            details: {
                found: details.found,
                valid: details.valid,
                productType: details.productType,
                plan: details.plan,
                maxDevices: details.maxDevices,
                activeDeviceCount: details.activeDevices.length
            }
        });
    }
    catch (err) {
        results.push({ name: '8. License Portal Metadata & Multi-Seat Lookup', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 9: Express Controller Endpoint Simulation (HTTP Status 200 & 400)
    // ─────────────────────────────────────────────────────────────
    try {
        let capturedStatus = 0;
        let capturedJson = null;
        const mockReq = {
            body: {
                licenseKey: 'RAVN-2LBM-ZJ9Y-RJX9-96UK',
                deviceId: 'MOCK-EXPRESS-REQ-01',
                deviceName: 'Express Test Mac'
            },
            headers: {},
            socket: { remoteAddress: '127.0.0.1' }
        };
        const mockRes = {
            status(code) {
                capturedStatus = code;
                return this;
            },
            json(data) {
                capturedJson = data;
                return this;
            }
        };
        await LicenseController.activate(mockReq, mockRes);
        assert(capturedStatus === 200, `Expected HTTP status 200, got ${capturedStatus}`);
        assert(capturedJson.success === true, 'JSON response must have success=true');
        assert(capturedJson.productType === 'suite', 'JSON response must have productType=suite');
        // Test missing parameter validation (HTTP 400)
        let missingStatus = 0;
        let missingJson = null;
        const mockReqMissing = {
            body: { licenseKey: 'RAVN-2LBM-ZJ9Y-RJX9-96UK' }, // Missing deviceId
            headers: {},
            socket: { remoteAddress: '127.0.0.1' }
        };
        const mockResMissing = {
            status(code) {
                missingStatus = code;
                return this;
            },
            json(data) {
                missingJson = data;
                return this;
            }
        };
        await LicenseController.activate(mockReqMissing, mockResMissing);
        assert(missingStatus === 400, `Expected HTTP status 400 for missing deviceId, got ${missingStatus}`);
        assert(missingJson.success === false, 'Missing deviceId must return success=false');
        results.push({
            name: '9. Express Controller Dispatch & HTTP Status Verification',
            passed: true,
            details: {
                validRequestStatus: capturedStatus,
                missingParamStatus: missingStatus,
                missingParamError: missingJson.error
            }
        });
    }
    catch (err) {
        results.push({ name: '9. Express Controller Dispatch & HTTP Status Verification', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 10: Frontend HTML & DOM Element Verification
    // ─────────────────────────────────────────────────────────────
    try {
        const activateHtmlPath = path.resolve(__dirname, '../../public/activate.html');
        const licenseHtmlPath = path.resolve(__dirname, '../../public/license.html');
        const actContent = fs.readFileSync(activateHtmlPath, 'utf8');
        const licContent = fs.readFileSync(licenseHtmlPath, 'utf8');
        // Check critical IDs and classes in activate.html
        const requiredActElements = [
            'id="actKey"',
            'id="actDeviceId"',
            'id="actDeviceName"',
            'id="statusCard_player"',
            'id="statusCard_dm"',
            'id="statusCard_remote"',
            'id="statusCard_kine"',
            'id="statusCard_editor"',
            'id="masterLaunchBtn"',
            'id="tokenDisplayBox"',
            'class="brand-logo-glass"',
            'src="/assets/logo.png"',
            'function handleKeyInput',
            'function submitActivation',
            'function renderActivationResults',
            'function downloadActiveKeyfile'
        ];
        for (const elem of requiredActElements) {
            assert(actContent.includes(elem), `activate.html missing required element/function: ${elem}`);
        }
        // Check critical elements in license.html
        const requiredLicElements = [
            'id="tabBtnActivate"',
            'id="tabContentActivate"',
            'id="actKeyInput"',
            'id="actMachineIdInput"',
            'id="btnActivateSeat"',
            'class="brand-logo-glass"',
            'src="/assets/logo.png"',
            'PRODUCT_PRICING_CATALOG',
            'function submitHardwareActivation'
        ];
        for (const elem of requiredLicElements) {
            assert(licContent.includes(elem), `license.html missing required element/function: ${elem}`);
        }
        results.push({
            name: '10. Frontend HTML & DOM Element Verification',
            passed: true,
            details: {
                activateHtmlChecked: true,
                licenseHtmlChecked: true,
                verifiedElements: requiredActElements.length + requiredLicElements.length
            }
        });
    }
    catch (err) {
        results.push({ name: '10. Frontend HTML & DOM Element Verification', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 11: Suwas VIP All-Products Activation & Email Lookup
    // ─────────────────────────────────────────────────────────────
    try {
        const suwasKey = 'RAVN-ELA3-HGBR-74PZ-D78R';
        const suwasEmail = 'suwasmgr77@gmail.com';
        const products = ['player', 'dm', 'remote', 'kine', 'editor'];
        for (const prod of products) {
            const res = await LicenseService.activateLicense({
                licenseKey: suwasKey,
                email: suwasEmail,
                productType: prod,
                deviceId: 'TEST-MAC-SUWAS-UUID-01',
                deviceName: 'Suwas MacBook Pro',
                osVersion: 'macOS 15.3',
                appVersion: '2.5.0'
            });
            assert(res.success === true, `Suwas VIP must unlock '${prod}': ${res.message}`);
            assert(res.productType === 'suite', `Expected suite entitlement for Suwas, got '${res.productType}'`);
            assert(res.maxDevices === 5, `Expected 5 seats for Suwas, got ${res.maxDevices}`);
            assert(res.unlockedProducts.includes(prod), `Suwas unlockedProducts must include '${prod}'`);
            assert(res.protocolUrls.remote.startsWith('ravnremote://activate'), 'protocolUrls must include ravnremote deep link');
            assert(res.protocolUrls.editor.startsWith('ravn-editor://activate'), 'protocolUrls must include editor deep link');
            const tokenObj = JSON.parse(Buffer.from(res.token, 'base64').toString('utf8'));
            assert(CryptoService.verifySignature(tokenObj.payload, tokenObj.signature), `Suwas token signature for '${prod}' must verify`);
        }
        const emailLookup = await LicenseService.getLicenseDetailsByEmail(suwasEmail);
        assert(emailLookup.found === true && emailLookup.valid === true, 'Suwas email lookup must find valid license');
        assert(emailLookup.licenseKey === suwasKey, `Expected ${suwasKey}, got ${emailLookup.licenseKey}`);
        assert(emailLookup.maxDevices === 5, `Expected 5 maxDevices via email lookup, got ${emailLookup.maxDevices}`);
        results.push({
            name: '11. Suwas VIP All-Products Activation & Email Lookup',
            passed: true,
            details: {
                licenseKey: suwasKey,
                email: suwasEmail,
                maxDevices: emailLookup.maxDevices,
                productsUnlocked: products,
                emailLookupVerified: true
            }
        });
    }
    catch (err) {
        results.push({ name: '11. Suwas VIP All-Products Activation & Email Lookup', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 12: Keshar VIP Cross-Product Activation & Email Lookup
    // ─────────────────────────────────────────────────────────────
    try {
        const kesharKey = 'RAVN-2LBM-ZJ9Y-RJX9-96UK';
        const kesharEmail = 'keesshhaarr1234@gmail.com';
        const products = ['player', 'dm', 'remote', 'kine', 'editor'];
        for (const prod of products) {
            const res = await LicenseService.activateLicense({
                licenseKey: kesharKey,
                email: kesharEmail,
                productType: prod,
                deviceId: 'TEST-MAC-SUITE-UUID-01',
                deviceName: 'Keshar Studio Mac'
            });
            assert(res.success === true, `Keshar VIP must unlock '${prod}': ${res.message}`);
            assert(res.maxDevices === 5, `Expected 5 seats for Keshar, got ${res.maxDevices}`);
        }
        const emailLookup = await LicenseService.getLicenseDetailsByEmail(kesharEmail);
        assert(emailLookup.found === true && emailLookup.valid === true, 'Keshar email lookup must find valid license');
        assert(emailLookup.licenseKey === kesharKey, `Expected ${kesharKey}, got ${emailLookup.licenseKey}`);
        assert(emailLookup.maxDevices === 5, `Expected 5 maxDevices via email lookup, got ${emailLookup.maxDevices}`);
        results.push({
            name: '12. Keshar VIP Cross-Product Activation & Email Lookup',
            passed: true,
            details: {
                licenseKey: kesharKey,
                email: kesharEmail,
                maxDevices: emailLookup.maxDevices,
                productsUnlocked: products,
                emailLookupVerified: true
            }
        });
    }
    catch (err) {
        results.push({ name: '12. Keshar VIP Cross-Product Activation & Email Lookup', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 13: RAVN Remote Play Standalone & Cross-Product Isolation
    // ─────────────────────────────────────────────────────────────
    try {
        const remoteKey = 'RAVN-REM4-PLAY-4KH1-VIP8';
        const remoteOk = await LicenseService.activateLicense({
            licenseKey: remoteKey,
            email: '',
            productType: 'remote',
            deviceId: 'TEST-MAC-REMOTE-UUID-01',
            deviceName: 'Remote Play Apple TV'
        });
        assert(remoteOk.success === true, `Remote Play key must activate remote: ${remoteOk.message}`);
        assert(remoteOk.productType === 'remote', `Expected 'remote', got '${remoteOk.productType}'`);
        assert(remoteOk.unlockedProducts.length === 1 && remoteOk.unlockedProducts[0] === 'remote', 'Remote standalone must ONLY unlock remote');
        const remoteToken = JSON.parse(Buffer.from(remoteOk.token, 'base64').toString('utf8'));
        assert(CryptoService.verifySignature(remoteToken.payload, remoteToken.signature), 'Remote token signature must verify');
        // Cross-product isolation checks
        const remoteOnPlayer = await LicenseService.activateLicense({
            licenseKey: remoteKey,
            email: '',
            productType: 'player',
            deviceId: 'TEST-MAC-REMOTE-UUID-01'
        });
        assert(remoteOnPlayer.success === false, 'Remote Play key must NOT activate Player Pro');
        const dmOnRemote = await LicenseService.activateLicense({
            licenseKey: 'RAVN-DM48-TURB-CHB7-PRO8',
            email: '',
            productType: 'remote',
            deviceId: 'TEST-MAC-DM-UUID-01'
        });
        assert(dmOnRemote.success === false, 'DM Turbo key must NOT activate Remote Play');
        const playerOnRemote = await LicenseService.activateLicense({
            licenseKey: 'RAVN-PLAY-8KVR-PRO1-VIP9',
            email: '',
            productType: 'remote',
            deviceId: 'TEST-MAC-PLAYER-UUID-01'
        });
        assert(playerOnRemote.success === false, 'Player Pro key must NOT activate Remote Play');
        results.push({
            name: '13. RAVN Remote Play Standalone & Cross-Product Isolation',
            passed: true,
            details: {
                remoteActivated: remoteOk.success,
                remoteBlockedOnPlayer: !remoteOnPlayer.success,
                dmBlockedOnRemote: !dmOnRemote.success,
                playerBlockedOnRemote: !playerOnRemote.success
            }
        });
    }
    catch (err) {
        results.push({ name: '13. RAVN Remote Play Standalone & Cross-Product Isolation', passed: false, error: err.message });
    }
    // Helper for mock Express req/res
    function createMockRes() {
        let status = 200;
        let body = null;
        const res = {
            status(code) { status = code; return this; },
            json(data) { body = data; return this; },
        };
        return { res, getStatus: () => status, getBody: () => body };
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 14: Apple App Store Review ID — Allowed from Apple IPv4/IPv6 + Short-Lived 48h Token + Relay
    // ─────────────────────────────────────────────────────────────
    try {
        const appleKey = AppleReviewSecurity.getReviewLicenseKey();
        const appleEmail = AppleReviewSecurity.getReviewEmail();
        AppleReviewSecurity.setEnabled(true);
        assert(isAppleOfficialIp('17.58.101.42') === true, '17.58.101.42 must match Apple 17.0.0.0/8');
        assert(isAppleOfficialIp('::ffff:17.253.144.10') === true, 'IPv4-mapped ::ffff:17.x must match Apple CIDR');
        assert(isAppleOfficialIp('2620:149:a44:200::12') === true, '2620:149::/32 must match Apple IPv6');
        assert(isAppleOfficialIp('2a01:b740:100::5') === true, '2a01:b740::/32 must match Apple EMEA IPv6');
        assert(isAppleOfficialIp('203.0.113.45') === false, 'Public non-Apple IP must NOT match Apple CIDR');
        const r1 = createMockRes();
        await LicenseController.activate({
            body: {
                licenseKey: appleKey,
                email: appleEmail,
                deviceId: 'APPLE-REVIEW-IPHONE-01',
                deviceName: 'Apple Review iPhone 16 Pro',
                osVersion: 'iOS 18.2',
                appVersion: '2.5.0',
                productType: 'remote',
            },
            headers: {
                'x-real-ip': '17.58.101.42',
                'user-agent': 'RavnRemotePlay/2.5 CFNetwork/1568.200 Darwin/24.2.0',
            },
            socket: { remoteAddress: '17.58.101.42' },
        }, r1.res);
        assert(r1.getStatus() === 200, `Apple IP activation must return 200, got ${r1.getStatus()}: ${JSON.stringify(r1.getBody())}`);
        const data = r1.getBody();
        assert(data.success === true, 'Apple Review activation must return success=true');
        assert(data.productType === 'suite', `Expected suite entitlement, got ${data.productType}`);
        assert(data.plan === 'proplus_annual', `Expected proplus_annual plan, got ${data.plan}`);
        assert(data.includesRelay === true, 'Apple Review license must unlock Pro+ 5G Global Relay');
        assert(data.maxDevices === 3, `Expected 3-device seat cap, got ${data.maxDevices}`);
        assert(!!data.expiresAt, 'Apple Review token must have short-lived expiry (never perpetual)');
        const expiryHours = (new Date(data.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60);
        assert(expiryHours > 1 && expiryHours <= 48.5, `Expected short-lived <=48h token TTL, got ${expiryHours.toFixed(1)}h`);
        const tokObj = JSON.parse(Buffer.from(data.token, 'base64').toString('utf8'));
        assert(CryptoService.verifySignature(tokObj.payload, tokObj.signature), 'Apple Review Ed25519 signature must verify');
        // Verify Relay allocation succeeds for Apple Reviewer
        const rRelay = createMockRes();
        await RelayController.allocate({
            body: {
                deviceId: 'APPLE-REVIEW-IPHONE-01',
                consoleId: 'PS5-REVIEW-TEST-01',
                platform: 'iOS 18.2',
                region: 'usWest',
                signedPayload: data.signedPayload,
                signature: data.signature,
            },
            headers: {
                'x-real-ip': '2620:149:a44:200::12',
                'user-agent': 'RavnRemotePlay/2.5 CFNetwork/1568.200 Darwin/24.2.0',
            },
            socket: { remoteAddress: '2620:149:a44:200::12' },
        }, rRelay.res);
        assert(rRelay.getStatus() === 200 && rRelay.getBody()?.success === true, `Apple Review relay allocation must succeed: ${JSON.stringify(rRelay.getBody())}`);
        results.push({
            name: '14. Apple App Store Review ID (Apple IPv4/IPv6 + 48h Token + Pro+ Relay)',
            passed: true,
            details: {
                status: r1.getStatus(),
                includesRelay: data.includesRelay,
                tokenTtlHours: Math.round(expiryHours * 10) / 10,
                relayAuthorized: rRelay.getBody()?.success === true,
            },
        });
    }
    catch (err) {
        results.push({ name: '14. Apple App Store Review ID (Apple IPv4/IPv6 + 48h Token + Pro+ Relay)', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 15: Apple Review Security — Non-Apple Public IP & X-Forwarded-For Spoofing BLOCKED
    // ─────────────────────────────────────────────────────────────
    try {
        const appleKey = AppleReviewSecurity.getReviewLicenseKey();
        const appleEmail = AppleReviewSecurity.getReviewEmail();
        // Direct external non-Apple IP
        const rExt = createMockRes();
        await LicenseController.activate({
            body: {
                licenseKey: appleKey,
                email: appleEmail,
                deviceId: 'EXTERNAL-ATTACKER-01',
                deviceName: 'MacBook Pro',
                osVersion: 'macOS 15.2',
            },
            headers: {
                'x-real-ip': '203.0.113.45',
                'user-agent': 'RavnRemotePlay/2.5 CFNetwork/1568 Darwin/24.2.0',
            },
            socket: { remoteAddress: '203.0.113.45' },
        }, rExt.res);
        assert(rExt.getStatus() === 403, `Non-Apple IP must be blocked with 403, got ${rExt.getStatus()}`);
        assert(rExt.getBody()?.code === 'APPLE_REVIEW_IP_BLOCKED', `Expected APPLE_REVIEW_IP_BLOCKED, got ${rExt.getBody()?.code}`);
        // X-Forwarded-For spoofing attempt (attacker prepends 17.58.101.42, Nginx appends real IP 198.51.100.77)
        const rSpoof = createMockRes();
        await LicenseController.activate({
            body: {
                licenseKey: appleKey,
                email: appleEmail,
                deviceId: 'SPOOF-ATTACKER-02',
                deviceName: 'MacBook Pro',
                osVersion: 'macOS 15.2',
            },
            headers: {
                'x-forwarded-for': '17.58.101.42, 198.51.100.77',
                'user-agent': 'RavnRemotePlay/2.5 CFNetwork/1568 Darwin/24.2.0',
            },
            socket: { remoteAddress: '198.51.100.77' },
        }, rSpoof.res);
        assert(rSpoof.getStatus() === 403, `X-Forwarded-For spoof must be blocked with 403, got ${rSpoof.getStatus()}`);
        assert(rSpoof.getBody()?.code === 'APPLE_REVIEW_IP_BLOCKED', `Expected APPLE_REVIEW_IP_BLOCKED on spoof, got ${rSpoof.getBody()?.code}`);
        results.push({
            name: '15. Apple Review Security — Non-Apple IP & XFF Spoofing Blocked (HTTP 403)',
            passed: true,
            details: {
                externalIpBlocked: rExt.getStatus() === 403,
                xffSpoofBlocked: rSpoof.getStatus() === 403,
            },
        });
    }
    catch (err) {
        results.push({ name: '15. Apple Review Security — Non-Apple IP & XFF Spoofing Blocked (HTTP 403)', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 16: Apple Review Security — Exact Key+Email Pairing & Non-Apple OS Blocking
    // ─────────────────────────────────────────────────────────────
    try {
        const appleKey = AppleReviewSecurity.getReviewLicenseKey();
        const appleEmail = AppleReviewSecurity.getReviewEmail();
        // Missing email on activate -> 403
        const rNoEmail = createMockRes();
        await LicenseController.activate({
            body: { licenseKey: appleKey, email: '', deviceId: 'APPLE-NO-EMAIL', osVersion: 'iOS 18.2' },
            headers: { 'x-real-ip': '17.58.101.42', 'user-agent': 'CFNetwork/1568 Darwin/24.2' },
            socket: { remoteAddress: '17.58.101.42' },
        }, rNoEmail.res);
        assert(rNoEmail.getStatus() === 403, `Missing email must return 403, got ${rNoEmail.getStatus()}`);
        // Email-only lookup -> 403 (never leaks key!)
        const rEmailOnly = createMockRes();
        await LicenseController.lookup({
            body: { email: appleEmail },
            headers: { 'x-real-ip': '17.58.101.42' },
            socket: { remoteAddress: '17.58.101.42' },
        }, rEmailOnly.res);
        assert(rEmailOnly.getStatus() === 403, `Email-only lookup must return 403, got ${rEmailOnly.getStatus()}`);
        assert(!JSON.stringify(rEmailOnly.getBody()).includes(appleKey), 'Email-only lookup must NEVER leak review key');
        // Non-Apple OS (Windows / Android / curl) from Apple IP -> 403
        const rWin = createMockRes();
        await LicenseController.activate({
            body: { licenseKey: appleKey, email: appleEmail, deviceId: 'WIN-PC-01', osVersion: 'Windows 11' },
            headers: { 'x-real-ip': '17.58.101.42', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
            socket: { remoteAddress: '17.58.101.42' },
        }, rWin.res);
        assert(rWin.getStatus() === 403 && rWin.getBody()?.code === 'APPLE_REVIEW_OS_BLOCKED', `Windows OS must be blocked: ${JSON.stringify(rWin.getBody())}`);
        results.push({
            name: '16. Apple Review Security — Exact Key+Email Pairing & Non-Apple OS Blocked',
            passed: true,
            details: {
                missingEmailBlocked: rNoEmail.getStatus() === 403,
                emailOnlyLookupBlocked: rEmailOnly.getStatus() === 403,
                windowsOsBlocked: rWin.getBody()?.code === 'APPLE_REVIEW_OS_BLOCKED',
            },
        });
    }
    catch (err) {
        results.push({ name: '16. Apple Review Security — Exact Key+Email Pairing & Non-Apple OS Blocked', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 17: Apple Review Master Kill-Switch Enforcement
    // ─────────────────────────────────────────────────────────────
    try {
        const appleKey = AppleReviewSecurity.getReviewLicenseKey();
        const appleEmail = AppleReviewSecurity.getReviewEmail();
        AppleReviewSecurity.setEnabled(false);
        const rOff = createMockRes();
        await LicenseController.activate({
            body: { licenseKey: appleKey, email: appleEmail, deviceId: 'APPLE-KILL-TEST', osVersion: 'iOS 18.2' },
            headers: { 'x-real-ip': '17.58.101.42', 'user-agent': 'CFNetwork/1568 Darwin/24.2' },
            socket: { remoteAddress: '17.58.101.42' },
        }, rOff.res);
        assert(rOff.getStatus() === 403 && rOff.getBody()?.code === 'APPLE_REVIEW_DISABLED', `Kill-switch off must return 403 APPLE_REVIEW_DISABLED, got ${JSON.stringify(rOff.getBody())}`);
        // Restore enabled state
        AppleReviewSecurity.setEnabled(true);
        const rOn = createMockRes();
        await LicenseController.activate({
            body: { licenseKey: appleKey, email: appleEmail, deviceId: 'APPLE-REVIEW-IPHONE-01', osVersion: 'iOS 18.2' },
            headers: { 'x-real-ip': '17.58.101.42', 'user-agent': 'CFNetwork/1568 Darwin/24.2' },
            socket: { remoteAddress: '17.58.101.42' },
        }, rOn.res);
        assert(rOn.getStatus() === 200 && rOn.getBody()?.success === true, 'Re-enabling kill-switch must restore Apple access');
        results.push({
            name: '17. Apple Review Master Kill-Switch (Disable / Re-Enable)',
            passed: true,
            details: { blockedWhenDisabled: true, restoredWhenEnabled: true },
        });
    }
    catch (err) {
        AppleReviewSecurity.setEnabled(true);
        results.push({ name: '17. Apple Review Master Kill-Switch (Disable / Re-Enable)', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 18: Public Zero-Leak Audit, 5-Page Redesign & Pricing Parity
    // ─────────────────────────────────────────────────────────────
    try {
        const publicDir = path.resolve(__dirname, '../../public');
        const htmlPages = ['index.html', 'license.html', 'activate.html', 'success.html', 'privacy.html', 'open.html'];
        const forbiddenSecrets = [
            AppleReviewSecurity.getReviewLicenseKey(),
            AppleReviewSecurity.getReviewEmail(),
            'RAVN-2LBM-ZJ9Y-RJX9-96UK',
            'RAVN-ELA3-HGBR-74PZ-D78R',
            'keesshhaarr1234@gmail.com',
            'suwasmgr77@gmail.com',
        ];
        for (const page of htmlPages) {
            const content = fs.readFileSync(path.join(publicDir, page), 'utf8');
            assert(content.includes('apple-theme.css?v=20261230-1'), `${page} must load cache-busted apple-theme.css?v=20261230-1`);
            assert(content.includes('ravn-motion.js?v=20261230-1'), `${page} must load shared lightweight ravn-motion.js?v=20261230-1`);
            assert(content.includes('id="mobileMenuBtn"') && content.includes('id="mobileDrawer"') && content.includes('mobile-drawer-cta-row'), `${page} must include accessible mobile navbar toggle, drawer, and CTA row`);
            assert(!content.includes('ravnBirdStage') && !content.includes('ravn-bird-stage'), `${page} must have 3D RAVN bird stage removed`);
            assert(!content.includes('parallax-ambient-stage') && !content.includes('apple-spotlight') && !content.includes('parallax-orb'), `${page} must have zero legacy background orb/rain effects`);
            assert(content.includes('<meta name="color-scheme" content="dark">'), `${page} must declare dark color-scheme meta`);
            assert(content.includes('class="apple-global-nav"'), `${page} must use unified Apple global nav`);
            for (const secret of forbiddenSecrets) {
                assert(!content.includes(secret), `SECURITY LEAK: ${page} must NOT contain ${secret}`);
            }
        }
        assert(!fs.existsSync(path.join(publicDir, 'assets/bird')), 'Unused white-fringe JPEG bird sprite folder must remain removed');
        assert(!fs.existsSync(path.join(publicDir, 'assets/bird-3d')), 'Removed 3D raven PNG sprite folder must remain removed');
        const indexHtml = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
        const licenseHtml = fs.readFileSync(path.join(publicDir, 'license.html'), 'utf8');
        const themeCss = fs.readFileSync(path.join(publicDir, 'assets/apple-theme.css'), 'utf8');
        const motionJs = fs.readFileSync(path.join(publicDir, 'assets/ravn-motion.js'), 'utf8');
        assert(themeCss.includes('--apple-black: #000000') && themeCss.includes('--apple-card-bg: #0b0d12') && themeCss.includes('.apple-footer-brand') && themeCss.includes('width: 104px;') && themeCss.includes('@media (max-width: 400px)'), 'apple-theme.css must define minimalist obsidian palette, calm hero stage crest, footer brand logo & responsive system');
        assert(!themeCss.includes('.ravn-bird-stage') && !themeCss.includes('.ravn-wing-fins') && !themeCss.includes('.parallax-ribbon-section') && !themeCss.includes('--ravn-rim-angle') && !themeCss.includes('.ravn-bg-switcher') && !themeCss.includes('parallax-orb') && !themeCss.includes('apple-spotlight') && !themeCss.includes('data-bg-theme'), 'apple-theme.css must contain zero 3D bird stages, spinning rims, wing fins, marquee ribbons, or background effect clutter');
        assert(motionJs.includes('initScrollChrome') && motionJs.includes('initRevealObservers') && motionJs.includes('initMobileDrawerHandlers') && motionJs.includes('initStatCountUpAnimations') && motionJs.includes('initTelemetryMeterAnimations'), 'ravn-motion.js must include lightweight scroll chrome, reveal observers, mobile drawer dismiss & telemetry animations');
        assert(!motionJs.includes('initRavnBirdCompanion') && !motionJs.includes('createRavnWebGLRenderer') && !motionJs.includes('ravnBirdStage') && !motionJs.includes('ravnBgCanvas') && !motionJs.includes('initBackgroundAtmosphere') && !motionJs.includes('drawThemeRaindrops') && !motionJs.includes('setRavnBackground'), 'ravn-motion.js must NOT contain removed 3D bird or legacy rain/theme engines');
        assert(!indexHtml.includes('ravn-wing-fins') && !indexHtml.includes('hero-product-dock') && indexHtml.includes('data-count-to="8"'), 'index.html must simplify hero (no duplicate dock or wing fins) and keep telemetry count-up spans');
        for (const platIcon of ['macos.png', 'ios.png', 'visionos.png', 'tvos.png']) {
            assert(fs.existsSync(path.join(publicDir, 'assets/icons/platforms', platIcon)), `Missing real Apple platform icon: ${platIcon}`);
            assert(indexHtml.includes(`/assets/icons/platforms/${platIcon}`), `index.html must reference /assets/icons/platforms/${platIcon}`);
            assert(licenseHtml.includes(`/assets/icons/platforms/${platIcon}`), `license.html must reference /assets/icons/platforms/${platIcon}`);
        }
        for (const browserIcon of ['chrome.png', 'firefox.png', 'edge.png', 'brave.png', 'safari.png']) {
            assert(fs.existsSync(path.join(publicDir, 'assets/icons/browsers', browserIcon)), `Missing real official browser icon: ${browserIcon}`);
            assert(indexHtml.includes(`/assets/icons/browsers/${browserIcon}`), `index.html must use real browser icon /assets/icons/browsers/${browserIcon}`);
        }
        assert(!indexHtml.includes('console-stage-aura') && !indexHtml.includes('hero-stage-spotlight'), 'index.html must keep all consoles clean without layered aura/spotlight filters');
        assert(!indexHtml.includes('parallax-ribbon-section') && !indexHtml.includes('data-parallax='), 'index.html must remove heavy marquee ribbons and parallax scroll attributes');
        assert(!indexHtml.includes('/assets/macos/') && !licenseHtml.includes('/assets/macos/'), 'Public HTML pages must use /downloads/macos/ product paths rather than legacy /assets/macos/');
        assert(!indexHtml.includes('/assets/screenshots/'), 'index.html must NOT contain static DM screenshots');
        assert(!indexHtml.includes('screenshotLightbox'), 'index.html must NOT contain removed screenshot lightbox');
        assert(!indexHtml.includes('topshelf_3840x1440.png') && !indexHtml.includes('hero-banner.png'), 'index.html must replace static banners with interactive demos');
        for (const demoId of ['heroShowcaseFrame', 'heroShowcaseViewport', 'heroStageInteractive', 'heroStageModeBtn', 'stageCard_promo', 'stageCard_demo', 'stageCard_remote', 'demoPlayerLab', 'playerEqDeck', 'demoDmLab', 'dmStreamMatrix', 'dmSparklineSvg', 'demoRemoteLab', 'consoleHardwareStage', 'controllerStudioBox', 'hapticL2Bar', 'relayActiveArc', 'relayRegionList', 'idxPlanBtn_free', 'free-plans', 'freeVsProDeepBreakdown', 'fvpTab_player', 'fvpTab_dm', 'fvpTab_remote', 'fvpSummaryStrip', 'fvpTableBody', 'heroShowcaseDownloadBar', 'heroPlatformBadges', 'dlBarPlayer', 'dlBarDm', 'dlBarRemote']) {
            assert(indexHtml.includes(`id="${demoId}"`), `index.html missing interactive demo, download bar, or Free plan component: ${demoId}`);
        }
        // Verify exact platform download availability (DM Turbo = macOS & iOS ONLY; Player Pro & Remote Play = all 4 Apple platforms)
        for (const url of ['/downloads/macos/Ravn%20VP/Ravn-VP-Universal.dmg', '/download/player/ios', '/download/player/visionos', '/download/player/tvos', '/downloads/macos/Ravn%20DM/Ravn-Universal.dmg', '/download/dm/ios', '/downloads/macos/Ravn%20RP/Ravn-RP-Universal.dmg', '/download/remote/ios', '/download/remote/visionos', '/download/remote/tvos']) {
            assert(indexHtml.includes(url) && licenseHtml.includes(url), `Both index.html and license.html must link ${url}`);
        }
        assert(!indexHtml.includes('/download/dm/visionos') && !indexHtml.includes('/download/dm/tvos'), 'DM Turbo must NOT have visionOS or Apple TV download links');
        assert(!licenseHtml.includes('/download/dm/visionos') && !licenseHtml.includes('/download/dm/tvos'), 'license.html must NOT link visionOS or Apple TV for DM Turbo');
        for (const consoleAsset of ['console-ps5-pro.jpg', 'console-xbox-series-x.jpg', 'console-moonlight-pc.jpg', 'console-cloud-hub.jpg']) {
            assert(fs.existsSync(path.join(publicDir, 'assets/demos', consoleAsset)), `Missing studio console asset: ${consoleAsset}`);
            assert(indexHtml.includes(`/assets/demos/${consoleAsset}`), `index.html must reference /assets/demos/${consoleAsset}`);
        }
        const promoScript = fs.readFileSync(path.resolve(__dirname, '../../src/scripts/generatePromoVideo.py'), 'utf8');
        assert(!/creative\s*os/i.test(promoScript) && !/creative\s*os/i.test(indexHtml), 'Zero "Creative OS" branding allowed anywhere');
        for (const adFile of [
            'ravn-promo.mp4',
            'ads/ravn-all-products-ad-16x9.mp4',
            'ads/ravn-all-products-ad-9x16.mp4',
            'ads/ravn-player-pro-ad-16x9.mp4',
            'ads/ravn-player-pro-ad-9x16.mp4',
            'ads/ravn-dm-turbo-ad-16x9.mp4',
            'ads/ravn-dm-turbo-ad-9x16.mp4',
            'ads/ravn-remote-play-ad-16x9.mp4',
            'ads/ravn-remote-play-ad-9x16.mp4',
        ]) {
            assert(fs.existsSync(path.join(publicDir, 'assets/video', adFile)), `Missing rendered ad video: ${adFile}`);
        }
        assert(indexHtml.includes('$69.99') && indexHtml.includes('$49.99') && indexHtml.includes('$89.99'), 'index.html must include Direct Web Remote Play pricing ($69.99 lifetime, $49.99/yr Pro+) and transparent Apple IAP comparison ($89.99)');
        assert(indexHtml.includes('initHeroReelAutoplayObserver') && indexHtml.includes('IntersectionObserver'), 'index.html must wire IntersectionObserver scroll autoplay/pause for heroMainVideo reel');
        assert(indexHtml.includes('Apple In-App Purchase') && licenseHtml.includes('Apple In-App Purchase'), 'index.html and license.html must disclose higher Apple In-App Purchase charges vs direct website pricing');
        assert(indexHtml.includes('FREE FOREVER ($0)') && indexHtml.includes('20 SKINS FREE') && indexHtml.includes('5 MB/S CAP'), 'index.html must include source-verified Free Forever ($0) analysis');
        assert(licenseHtml.includes('proplus_annual') && licenseHtml.includes('proplus_monthly'), 'license.html must expose Pro+ 5G Relay tiers');
        assert(licenseHtml.includes('id="freeTierBreakdownCard"') && licenseHtml.includes('id="freeHubIncludedList"') && licenseHtml.includes('id="freeHubUpgradeList"'), 'license.html must expose dynamic Free Forever ($0) comparison card');
        // Verify purchase channel policy (Apple IAP > Direct Website price; non-Apple redirects to website)
        const rpPolicy = StripeService.getRemotePlayChannelPolicy();
        assert(rpPolicy.platformRouting.ios === 'apple_iap' && rpPolicy.platformRouting.macos === 'apple_iap' && rpPolicy.platformRouting.tvos === 'apple_iap' && rpPolicy.platformRouting.visionos === 'apple_iap', 'Apple platforms must route to apple_iap');
        assert(rpPolicy.platformRouting.android === 'website_redirect' && rpPolicy.platformRouting.windows === 'website_redirect', 'Android & Windows must route to website_redirect');
        assert(rpPolicy.appleInAppPurchaseUSD.monthly > rpPolicy.websiteDirectUSD.monthly && rpPolicy.appleInAppPurchaseUSD.annual > rpPolicy.websiteDirectUSD.annual && rpPolicy.appleInAppPurchaseUSD.lifetime > rpPolicy.websiteDirectUSD.lifetime && rpPolicy.appleInAppPurchaseUSD.proplus_annual > rpPolicy.websiteDirectUSD.proplus_annual, 'Apple In-App Purchase pricing must strictly exceed Direct Website pricing');
        // Exact 8-currency Stripe backend parity check across all 3 standalone products
        const expected8Curr = {
            player: {
                usd: { monthly: 399, annual: 3499, lifetime: 0, family: 8999 },
                eur: { monthly: 369, annual: 3199, lifetime: 0, family: 8299 },
                gbp: { monthly: 319, annual: 2799, lifetime: 0, family: 7199 },
                aud: { monthly: 599, annual: 5299, lifetime: 0, family: 13499 },
                cad: { monthly: 549, annual: 4799, lifetime: 0, family: 12499 },
                jpy: { monthly: 600, annual: 5280, lifetime: 0, family: 13480 },
                inr: { monthly: 32900, annual: 289900, lifetime: 0, family: 749900 },
                npr: { monthly: 52900, annual: 469900, lifetime: 0, family: 1199900 },
            },
            dm: {
                usd: { monthly: 599, annual: 4999, lifetime: 9999, family: 14999 },
                eur: { monthly: 549, annual: 4599, lifetime: 8999, family: 13999 },
                gbp: { monthly: 479, annual: 3999, lifetime: 7999, family: 11999 },
                aud: { monthly: 899, annual: 7499, lifetime: 14999, family: 22499 },
                cad: { monthly: 829, annual: 6799, lifetime: 13499, family: 19999 },
                jpy: { monthly: 900, annual: 7480, lifetime: 14980, family: 22480 },
                inr: { monthly: 49900, annual: 419900, lifetime: 829900, family: 1249900 },
                npr: { monthly: 79900, annual: 669900, lifetime: 1329900, family: 1999900 },
            },
            remote: {
                usd: { monthly: 499, annual: 3999, lifetime: 6999, family: 11999, proplus_monthly: 599, proplus_annual: 4999 },
                eur: { monthly: 459, annual: 3699, lifetime: 6499, family: 10999, proplus_monthly: 549, proplus_annual: 4599 },
                gbp: { monthly: 399, annual: 3199, lifetime: 5499, family: 9499, proplus_monthly: 479, proplus_annual: 3999 },
                aud: { monthly: 749, annual: 5999, lifetime: 10499, family: 17999, proplus_monthly: 899, proplus_annual: 7499 },
                cad: { monthly: 679, annual: 5499, lifetime: 9499, family: 16499, proplus_monthly: 829, proplus_annual: 6799 },
                jpy: { monthly: 750, annual: 5980, lifetime: 10480, family: 17980, proplus_monthly: 900, proplus_annual: 7480 },
                inr: { monthly: 41900, annual: 329900, lifetime: 579900, family: 999900, proplus_monthly: 49900, proplus_annual: 419900 },
                npr: { monthly: 66900, annual: 529900, lifetime: 929900, family: 1599900, proplus_monthly: 79900, proplus_annual: 669900 },
            },
        };
        for (const checkProd of ['player', 'dm', 'remote', 'kine', 'suite']) {
            const usdCheck = StripeService.getProductPricing(checkProd, 'usd');
            assert(usdCheck.annual > 999 && usdCheck.annual <= 4999, `${checkProd}/usd annual (${usdCheck.annual}) must be > $9.99 and <= $49.99`);
        }
        for (const prod of ['player', 'dm', 'remote']) {
            for (const [curr, exp] of Object.entries(expected8Curr[prod])) {
                const got = StripeService.getProductPricing(prod, curr);
                assert(got.monthly === exp.monthly, `${prod}/${curr} monthly mismatch: ${got.monthly} vs ${exp.monthly}`);
                assert(got.annual === exp.annual, `${prod}/${curr} annual mismatch: ${got.annual} vs ${exp.annual}`);
                assert(got.lifetime === exp.lifetime, `${prod}/${curr} lifetime mismatch: ${got.lifetime} vs ${exp.lifetime}`);
                assert(got.family === exp.family, `${prod}/${curr} family mismatch: ${got.family} vs ${exp.family}`);
                if (exp.proplus_monthly !== undefined) {
                    assert(got.proplus_monthly === exp.proplus_monthly, `${prod}/${curr} proplus_monthly mismatch`);
                    assert(got.proplus_annual === exp.proplus_annual, `${prod}/${curr} proplus_annual mismatch`);
                }
            }
        }
        results.push({
            name: '18. Public Zero-Leak, Interactive Demos & Exact 8-Currency Pricing Parity Audit',
            passed: true,
            details: {
                pagesVerified: htmlPages.length,
                zeroLeaksConfirmed: true,
                productDmgLinksVerified: true,
                staticScreenshotsRemoved: true,
                interactiveDemosVerified: 3,
                currenciesParityChecked: 8,
            },
        });
    }
    catch (err) {
        results.push({ name: '18. Public Zero-Leak Security, 5-Page Redesign & Pricing Parity Audit', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 19: Direct-Activation Deep Links, Apple AASA Universal Links & Nginx Routing
    // ─────────────────────────────────────────────────────────────
    try {
        const aasa = DeepLinkService.buildAppleAppSiteAssociation();
        assert(Array.isArray(aasa.applinks?.details) && aasa.applinks.details.length === 3, 'AASA must declare 3 Apple Universal Link app details');
        const allAppIds = aasa.applinks.details.flatMap((d) => d.appIDs);
        assert(allAppIds.includes('78YS9Y4X69.Purrfect-pal-studio.Ravn-Player'), 'AASA must include RAVN Player Pro App ID');
        assert(allAppIds.includes('78YS9Y4X69.Purrfect-pal-studio.Ravn'), 'AASA must include RAVN DM Turbo App ID');
        assert(allAppIds.includes('78YS9Y4X69.Purrfect-pal-studio.Ravn-remote-play'), 'AASA must include RAVN Remote Play App ID');
        const dmLinks = DeepLinkService.buildActivationLinks({
            productType: 'dm',
            licenseKey: 'RAVN-DM48-TURB-CHB7-PRO8',
            email: 'creator@example.com',
            token: 'SAMPLE_TOKEN_123',
        });
        assert(dmLinks.primaryCustomUrl.startsWith('ravn://activate?'), `DM primaryCustomUrl must target native ravn:// listener, got ${dmLinks.primaryCustomUrl}`);
        assert(dmLinks.primaryCustomUrl.includes('email=creator%40example.com'), 'DM deep link must include email param');
        assert(dmLinks.protocolUrls.dm.startsWith('ravn-dm://activate?'), 'protocolUrls.dm must remain backwards-compatible');
        assert(dmLinks.protocolUrls.dmNative.startsWith('ravn://activate?'), 'protocolUrls.dmNative must expose native ravn:// scheme');
        assert(dmLinks.primaryUniversalUrl.includes('/open/dm/activate?'), 'DM Universal Link must route to /open/dm/activate');
        const remoteLinks = DeepLinkService.buildActivationLinks({
            productType: 'remote',
            licenseKey: 'RAVN-REM4-PLAY-4KH1-VIP8',
            email: 'gamer@example.com',
            token: 'SAMPLE_REMOTE_TOKEN',
        });
        assert(remoteLinks.primaryCustomUrl.startsWith('ravnremote://activate?'), 'Remote Play deep link must use ravnremote://');
        assert(remoteLinks.primaryUniversalUrl.includes('/open/remote/activate?'), 'Remote Play Universal Link must route to /open/remote/activate');
        const playerLinks = DeepLinkService.buildActivationLinks({
            productType: 'player',
            licenseKey: 'RAVN-PLAY-8KVR-PRO1-VIP9',
            email: 'cinema@example.com',
            token: 'SAMPLE_PLAYER_TOKEN',
        });
        assert(playerLinks.primaryCustomUrl.startsWith('ravn-player://activate?'), 'Player Pro deep link must use ravn-player://');
        assert(playerLinks.primaryUniversalUrl.includes('/open/player/activate?'), 'Player Pro Universal Link must route to /open/player/activate');
        // Controller AASA & spec checks
        let aasaHeader = '';
        let aasaStatus = 0;
        let aasaRaw = '';
        const mockAasaRes = {
            setHeader(k, v) { if (k.toLowerCase() === 'content-type')
                aasaHeader = v; },
            status(code) { aasaStatus = code; return this; },
            send(body) { aasaRaw = body; return this; },
        };
        DeepLinkController.serveAppleAppSiteAssociation({}, mockAasaRes);
        assert(aasaStatus === 200 && aasaHeader.includes('application/json'), 'AASA endpoint must respond 200 application/json');
        assert(JSON.parse(aasaRaw).applinks.details.length === 3, 'AASA JSON must parse cleanly with 3 app entries');
        const specRes = createMockRes();
        DeepLinkController.getSpec({}, specRes.res);
        assert(specRes.getStatus() === 200 && specRes.getBody()?.products?.dm?.primaryScheme === 'ravn://activate', 'Deep-link spec endpoint must publish DM ravn://activate contract');
        const buildRes = createMockRes();
        DeepLinkController.buildLinks({ body: { productType: 'remote', licenseKey: 'RAVN-REM4-PLAY-4KH1-VIP8', email: 'a@b.com' } }, buildRes.res);
        assert(buildRes.getStatus() === 200 && buildRes.getBody()?.primaryCustomUrl?.startsWith('ravnremote://activate?'), 'POST /api/v1/deeplink/build must build remote deep link');
        // Frontend & Nginx integration checks
        const publicDir = path.resolve(__dirname, '../../public');
        const openHtml = fs.readFileSync(path.join(publicDir, 'open.html'), 'utf8');
        const licenseHtml = fs.readFileSync(path.join(publicDir, 'license.html'), 'utf8');
        const activateHtml = fs.readFileSync(path.join(publicDir, 'activate.html'), 'utf8');
        const successHtml = fs.readFileSync(path.join(publicDir, 'success.html'), 'utf8');
        const nginxConf = fs.readFileSync(path.resolve(__dirname, '../../../nginx/conf.d/default.conf'), 'utf8');
        assert(openHtml.includes('ravn-player') && openHtml.includes('ravnremote') && openHtml.includes('/downloads/macos/Ravn%20DM/Ravn-Universal.dmg') && openHtml.includes('/downloads/macos/Ravn%20RP/Ravn-RP-Universal.dmg') && openHtml.includes('/downloads/macos/Ravn%20VP/Ravn-VP-Universal.dmg') && !openHtml.includes('/download/dm/visionos'), 'open.html must link Ravn DM/RP/VP exact .dmg paths and respect DM macOS+iOS-only availability');
        assert(licenseHtml.includes('id="manageDeepLinkBar"') && licenseHtml.includes('copyActiveUniversalLink'), 'license.html must expose Seat Manager direct-activation deep-link bar');
        assert(activateHtml.includes('id="deepLinkUriDisplay"') && activateHtml.includes('id="dmNativeLaunchBtn"'), 'activate.html must expose Universal Link URI and native DM ravn:// button');
        assert(successHtml.includes('id="universalOpenLink"') && successHtml.includes('copyDeepLinkUrl'), 'success.html must expose Universal Link and copy deep-link button');
        assert(nginxConf.includes('location = /.well-known/apple-app-site-association') && /location ~ \^\/\(open\|deeplink(\|party)?\)/.test(nginxConf), 'nginx default.conf must proxy Apple AASA and /open deep-link bridge to ravn-api');
        const k8sIngress = fs.readFileSync(path.resolve(__dirname, '../../../k8s/ingress.yaml'), 'utf8');
        assert(k8sIngress.includes('path: /license\n            pathType: Exact') && k8sIngress.includes('path: /license/\n            pathType: Exact'), 'k8s/ingress.yaml must match Exact /license and /license/ before Prefix /license/');
        assert(nginxConf.includes('location = /license {') && nginxConf.includes('location = /license/ {') && nginxConf.includes('location @player_license_root {') && nginxConf.includes('location ~ ^/license/(.+)$ {') && !nginxConf.includes('location /license/ {') && nginxConf.includes('location ~ ^/(portal|my-license)/?$ {') && nginxConf.includes('location ~ ^/(activate|device-activation)/?$ {'), 'nginx default.conf must serve exact /license and /license/ GET portal, isolate /license/* subpaths cleanly, and avoid prefix /license/ auto-redirect');
        results.push({
            name: '19. Direct-Activation Deep Links, Apple AASA Universal Links & Nginx Routing',
            passed: true,
            details: {
                aasaAppIds: allAppIds,
                dmNativeScheme: 'ravn://activate',
                remoteScheme: 'ravnremote://activate',
                playerScheme: 'ravn-player://activate',
                universalBridgeVerified: true,
                nginxAasaProxied: true,
            },
        });
    }
    catch (err) {
        results.push({ name: '19. Direct-Activation Deep Links, Apple AASA Universal Links & Nginx Routing', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // TEST 20: Dedicated macOS DMG Folder (/downloads/macos/Ravn DM|RP|VP/) & Nginx Distribution
    // ─────────────────────────────────────────────────────────────
    try {
        const publicDir = path.resolve(__dirname, '../../public');
        const macosFolder = path.join(publicDir, 'downloads/macos');
        assert(fs.existsSync(macosFolder) && fs.statSync(macosFolder).isDirectory(), 'ravn-app/public/downloads/macos directory must exist');
        for (const sub of ['Ravn DM', 'Ravn RP', 'Ravn VP']) {
            const subDir = path.join(macosFolder, sub);
            assert(fs.existsSync(subDir) && fs.statSync(subDir).isDirectory(), `Product macOS folder must exist: ${sub}`);
        }
        assert(fs.existsSync(path.join(macosFolder, 'Ravn DM', 'Ravn-Universal.dmg')), 'ravn-app/public/downloads/macos/Ravn DM/Ravn-Universal.dmg must exist');
        const nginxConf = fs.readFileSync(path.resolve(__dirname, '../../../nginx/conf.d/default.conf'), 'utf8');
        assert(nginxConf.includes('location = /downloads/macos {') && nginxConf.includes('location ^~ /downloads/macos/ {'), 'nginx default.conf must define /downloads/macos redirect and ^~ /downloads/macos/ block');
        assert(nginxConf.includes('autoindex on;') && nginxConf.includes('application/x-apple-diskimage'), 'nginx /downloads/macos/ must enable autoindex and application/x-apple-diskimage media type');
        assert(nginxConf.includes('location ^~ /download/ {'), 'nginx default.conf must cleanly proxy /download/ to ravn-api without forcing attachment headers onto App Store redirects');
        const composeYaml = fs.readFileSync(path.resolve(__dirname, '../../../docker-compose.yml'), 'utf8');
        assert(composeYaml.includes('./ravn-app/public/downloads/macos:/app/public/downloads/macos:ro'), 'docker-compose.yml must mount ./ravn-app/public/downloads/macos into ravn-api');
        const catalogRes = createMockRes();
        DownloadController.getPlatformCatalog({}, catalogRes.res);
        const catalogBody = catalogRes.getBody();
        assert(catalogBody?.macosDownloadsFolder === '/downloads/macos/', 'Catalog API must expose /downloads/macos/ folder path');
        assert(catalogBody?.productFolders?.dm === '/downloads/macos/Ravn%20DM/', 'Catalog API must map dm to /downloads/macos/Ravn%20DM/');
        assert(catalogBody?.productFolders?.remote === '/downloads/macos/Ravn%20RP/', 'Catalog API must map remote to /downloads/macos/Ravn%20RP/');
        assert(catalogBody?.productFolders?.player === '/downloads/macos/Ravn%20VP/', 'Catalog API must map player to /downloads/macos/Ravn%20VP/');
        assert(catalogBody?.products?.dm?.macosDirectUrl === '/downloads/macos/Ravn%20DM/Ravn-Universal.dmg', 'Catalog API must resolve dm macosDirectUrl inside Ravn DM folder');
        assert(Array.isArray(catalogBody?.macosDmgFiles) && catalogBody.macosDmgFiles.some((f) => f.relativePath === 'Ravn DM/Ravn-Universal.dmg'), 'Catalog API must list Ravn DM/Ravn-Universal.dmg in macosDmgFiles');
        // Controller HTML index & subfolder index checks
        const createHtmlCaptureRes = () => {
            const headersMap = {};
            let status = 200;
            let body = '';
            const res = {
                setHeader(k, v) { headersMap[k.toLowerCase()] = v; },
                status(code) { status = code; return this; },
                send(val) { body = val; return this; },
                json(val) { body = JSON.stringify(val); return this; },
            };
            return { res, getStatus: () => status, getHeaders: () => headersMap, getBody: () => body };
        };
        const rootListRes = createHtmlCaptureRes();
        DownloadController.handleMacosDownloadsRequest({ path: '/downloads/macos/', query: {} }, rootListRes.res);
        assert(rootListRes.getStatus() === 200 &&
            (rootListRes.getHeaders()['content-type'] || '').includes('text/html') &&
            rootListRes.getBody().includes('/downloads/macos/Ravn%20DM/') &&
            rootListRes.getBody().includes('/downloads/macos/Ravn%20RP/') &&
            rootListRes.getBody().includes('/downloads/macos/Ravn%20VP/') &&
            rootListRes.getBody().includes('/downloads/macos/Ravn%20DM/Ravn-Universal.dmg'), 'GET /downloads/macos/ must render Ravn DM, Ravn RP, Ravn VP folders and Ravn-Universal.dmg');
        const dmSubRes = createHtmlCaptureRes();
        DownloadController.handleMacosDownloadsRequest({ path: '/downloads/macos/Ravn%20DM/', query: {} }, dmSubRes.res);
        assert(dmSubRes.getStatus() === 200 && dmSubRes.getBody().includes('/downloads/macos/Ravn%20DM/Ravn-Universal.dmg'), 'GET /downloads/macos/Ravn%20DM/ must render Ravn DM folder contents');
        // Direct file streaming + /download/dm/macos product routing
        const fileRes = createHtmlCaptureRes();
        DownloadController.handleMacosDownloadsRequest({ path: '/downloads/macos/Ravn%20DM/Ravn-Universal.dmg', query: {} }, fileRes.res);
        assert(fileRes.getStatus() === 200 &&
            (fileRes.getHeaders()['content-disposition'] || '').includes('Ravn-Universal.dmg') &&
            fileRes.getBody().endsWith(path.join('downloads', 'macos', 'Ravn DM', 'Ravn-Universal.dmg')), 'GET /downloads/macos/Ravn%20DM/Ravn-Universal.dmg must stream DMG with attachment header');
        const dmPlatformRes = createHtmlCaptureRes();
        DownloadController.downloadForPlatform({ params: { product: 'dm', platform: 'macos' } }, dmPlatformRes.res);
        assert(dmPlatformRes.getStatus() === 200 &&
            (dmPlatformRes.getHeaders()['content-disposition'] || '').includes('Ravn-Universal.dmg') &&
            dmPlatformRes.getBody().endsWith(path.join('downloads', 'macos', 'Ravn DM', 'Ravn-Universal.dmg')), '/download/dm/macos must resolve directly to Ravn DM/Ravn-Universal.dmg');
        // Ensure empty Ravn RP / Ravn VP never serve DM's DMG and redirect cleanly until uploaded
        for (const emptySpec of [
            { prod: 'remote', dmgUrl: '/downloads/macos/Ravn%20RP/Ravn-RP-Universal.dmg' },
            { prod: 'player', dmgUrl: '/downloads/macos/Ravn%20VP/Ravn-VP-Universal.dmg' },
        ]) {
            let redirCode = 0;
            let redirUrl = '';
            const redirMockRes = {
                redirect(code, url) { redirCode = code; redirUrl = url; },
                status() { return this; },
                json() { return this; },
            };
            DownloadController.downloadForPlatform({ params: { product: emptySpec.prod, platform: 'macos' } }, redirMockRes);
            assert(redirCode === 302 && redirUrl.includes('apps.apple.com') && !redirUrl.includes('Ravn-Universal.dmg'), `${emptySpec.prod}/macos fallback must redirect cleanly to Apple Store when subfolder is empty (got ${redirCode} ${redirUrl})`);
            let canonicalCode = 0;
            let canonicalUrl = '';
            const canonicalMockRes = {
                redirect(code, url) { canonicalCode = code; canonicalUrl = url; },
                status() { return this; },
                json() { return this; },
            };
            DownloadController.handleMacosDownloadsRequest({ path: decodeURIComponent(emptySpec.dmgUrl), query: {} }, canonicalMockRes);
            assert(canonicalCode === 302 && canonicalUrl.includes('apps.apple.com'), `${emptySpec.dmgUrl} must gracefully fall back to Apple Store while DMG is not uploaded yet (got ${canonicalCode} ${canonicalUrl})`);
        }
        const badFileRes = createMockRes();
        DownloadController.handleMacosDownloadsRequest({ path: '/downloads/macos/../secret.dmg', query: {} }, badFileRes.res);
        assert(badFileRes.getStatus() === 404, 'Path traversal attempt in /downloads/macos/ must return 404');
        const missingFileRes = createMockRes();
        DownloadController.handleMacosDownloadsRequest({ path: '/downloads/macos/Ravn%20VP/DoesNotExist.dmg', query: {} }, missingFileRes.res);
        assert(missingFileRes.getStatus() === 404, 'Missing DMG in /downloads/macos/Ravn%20VP/ must return 404');
        results.push({
            name: '20. Dedicated macOS DMG Folder (/downloads/macos/Ravn DM|RP|VP/) & Nginx Distribution',
            passed: true,
            details: {
                folderPath: 'ravn-app/public/downloads/macos',
                productFolders: catalogBody.productFolders,
                filesFound: catalogBody.macosDmgFiles.map((f) => f.relativePath),
                nginxLocationAdded: true,
                dockerVolumeMounted: true,
            },
        });
    }
    catch (err) {
        results.push({ name: '20. Dedicated macOS DMG Folder (/downloads/macos/Ravn DM|RP|VP/) & Nginx Distribution', passed: false, error: err.message });
    }
    // ─────────────────────────────────────────────────────────────
    // SUMMARY OUTPUT
    // ─────────────────────────────────────────────────────────────
    console.log('\n================== TEST RESULTS ==================');
    let passCount = 0;
    for (const r of results) {
        if (r.passed) {
            passCount++;
            console.log(`✅ [PASS] ${r.name}`);
            if (r.details) {
                console.log(`   ${JSON.stringify(r.details)}`);
            }
        }
        else {
            console.log(`❌ [FAIL] ${r.name}`);
            console.log(`   Error: ${r.error}`);
        }
    }
    console.log(`\nTOTAL: ${passCount}/${results.length} PASSED`);
    if (passCount === results.length) {
        console.log('🎉 ALL PRODUCT ACTIVATION TESTS PASSED PERFECTLY!\n');
    }
    else {
        process.exit(1);
    }
}
runAllTests().catch((e) => {
    console.error('Fatal test error:', e);
    process.exit(1);
});
