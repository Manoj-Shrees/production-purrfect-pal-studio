import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
function assert(condition, msg) {
    if (!condition)
        throw new Error(msg);
}
function testClientLogic() {
    console.log('╔══════════════════════════════════════════════════════════════╗');
    console.log('║ 🧪 FRONTEND CLIENT DOM & LOGIC SIMULATION TEST               ║');
    console.log('╚══════════════════════════════════════════════════════════════╝\n');
    const actHtml = fs.readFileSync(path.resolve(__dirname, '../../public/activate.html'), 'utf8');
    // Extract <script> content from activate.html
    const scriptMatch = actHtml.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i);
    assert(!!scriptMatch, 'activate.html must contain a <script> block');
    const scriptCode = scriptMatch[1];
    // Mock DOM environment for testing client functions
    const mockElements = {};
    function getOrCreateElement(id) {
        if (!mockElements[id]) {
            mockElements[id] = {
                id,
                value: '',
                textContent: '',
                innerHTML: '',
                className: '',
                style: {},
                classList: {
                    classes: new Set(),
                    add(c) { this.classes.add(c); },
                    remove(c) { this.classes.delete(c); },
                    contains(c) { return this.classes.has(c); }
                },
                scrollIntoView: () => { }
            };
        }
        return mockElements[id];
    }
    // Prepopulate DOM elements expected by script
    const elementIds = [
        'chip_suite', 'chip_player', 'chip_dm', 'chip_remote',
        'detectedProductBadge', 'actKey', 'actDeviceId', 'actDeviceName', 'actEmail',
        'actError', 'terminalLogBox', 'actResultDashboard', 'activateBtn',
        'resProductBadge', 'resPlanBadge', 'resSeatsBadge', 'actBannerSubtitle',
        'tokenDisplayBox', 'masterLaunchBtn',
        'statusCard_player', 'statusCard_dm', 'statusCard_remote', 'statusCard_kine', 'statusCard_editor',
        'badge_player', 'badge_dm', 'badge_remote', 'badge_kine', 'badge_editor',
        'action_player', 'action_dm', 'action_remote', 'action_kine', 'action_editor',
        'termLine1', 'termLine2', 'termLine3', 'termLine4'
    ];
    elementIds.forEach(id => getOrCreateElement(id));
    const mockWindow = {
        addEventListener: () => { },
        location: { search: '' },
        navigator: { userAgent: 'Macintosh; Intel Mac OS X 10_15_7', platform: 'MacIntel', language: 'en-US' },
        screen: { colorDepth: 24, width: 1920, height: 1080 },
        localStorage: {
            store: {},
            getItem(k) { return this.store[k] || null; },
            setItem(k, v) { this.store[k] = v; }
        }
    };
    const mockDocument = {
        getElementById: (id) => getOrCreateElement(id),
        querySelectorAll: () => []
    };
    // Evaluate script in mock context
    const context = {
        window: mockWindow,
        document: mockDocument,
        navigator: mockWindow.navigator,
        screen: mockWindow.screen,
        localStorage: mockWindow.localStorage,
        setTimeout: (fn) => fn(),
        encodeURIComponent: encodeURIComponent,
        fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    };
    const runner = new Function(...Object.keys(context), scriptCode + `
    return {
      selectActivationTarget,
      handleKeyInput,
      updateDetectedBadge,
      autoDetectDeviceId,
      renderActivationResults,
      getActiveTarget: () => activeTarget
    };`);
    const client = runner(...Object.values(context));
    // 1. Test Key Format Auto-Detection
    console.log('▶ Test 1: Key format recognition...');
    client.handleKeyInput('RAVN-PLAY-8KVR-PRO1-VIP9');
    assert(client.getActiveTarget() === 'player', `Expected target 'player', got '${client.getActiveTarget()}'`);
    assert(mockElements['detectedProductBadge'].textContent.includes('RAVN PLAYER PRO'), 'Badge must display Player Pro');
    console.log('  ✅ RAVN-PLAY-* detected as Player Pro');
    client.handleKeyInput('RAVN-DM48-TURB-CHB7-PRO8');
    assert(client.getActiveTarget() === 'dm', `Expected target 'dm', got '${client.getActiveTarget()}'`);
    assert(mockElements['detectedProductBadge'].textContent.includes('DOWNLOAD MANAGER TURBO'), 'Badge must display DM Turbo');
    console.log('  ✅ RAVN-DM-* detected as DM Turbo');
    client.handleKeyInput('RAVN-REM4-PLAY-4KH1-VIP8');
    assert(client.getActiveTarget() === 'remote', `Expected target 'remote', got '${client.getActiveTarget()}'`);
    assert(mockElements['detectedProductBadge'].textContent.includes('RAVN REMOTE PLAY'), 'Badge must display RAVN Remote Play');
    console.log('  ✅ RAVN-REM* detected as RAVN Remote Play');
    client.handleKeyInput('RAVN-2LBM-ZJ9Y-RJX9-96UK');
    assert(client.getActiveTarget() === 'suite', `Expected target 'suite' for Keshar VIP, got '${client.getActiveTarget()}'`);
    assert(mockElements['detectedProductBadge'].textContent.includes('RAVN SUITE'), 'Badge must display Suite');
    console.log('  ✅ RAVN-2LBM-* (Keshar VIP) auto-detected as All-Products VIP');
    client.handleKeyInput('RAVN-ELA3-HGBR-74PZ-D78R');
    assert(client.getActiveTarget() === 'suite', `Expected target 'suite' for Suwas VIP, got '${client.getActiveTarget()}'`);
    assert(mockElements['detectedProductBadge'].textContent.includes('RAVN SUITE'), 'Badge must display Suite');
    console.log('  ✅ RAVN-ELA3-* (Suwas VIP) auto-detected as All-Products VIP');
    // 2. Test Hardware Machine ID Generation
    console.log('\n▶ Test 2: Hardware Device ID generation...');
    client.autoDetectDeviceId();
    const generatedDevId = mockElements['actDeviceId'].value;
    assert(generatedDevId.startsWith('RAVN-MAC-'), `Device ID must start with RAVN-MAC-, got '${generatedDevId}'`);
    assert(mockElements['actDeviceName'].value.includes('MacBook-Pro'), 'Device name must indicate MacBook-Pro');
    console.log(`  ✅ Generated Hardware UUID: ${generatedDevId}`);
    console.log(`  ✅ Assigned Friendly Name: ${mockElements['actDeviceName'].value}`);
    // 3. Test Dynamic Matrix Rendering for Suite
    console.log('\n▶ Test 3: Dynamic Matrix Rendering for RAVN SUITE...');
    client.renderActivationResults({
        productType: 'suite',
        plan: 'lifetime',
        maxDevices: 3,
        activatedCount: 1,
        deviceName: 'Studio M3 Max',
        token: 'TEST-TOKEN-SUITE'
    }, 'RAVN-2LBM-ZJ9Y-RJX9-96UK');
    assert(mockElements['statusCard_player'].className.includes('active-unlocked'), 'Player card must be active-unlocked for Suite');
    assert(mockElements['statusCard_dm'].className.includes('active-unlocked'), 'DM card must be active-unlocked for Suite');
    assert(mockElements['statusCard_remote'].className.includes('active-unlocked'), 'Remote Play card must be active-unlocked for Suite');
    assert(mockElements['statusCard_kine'].className.includes('active-unlocked'), 'Kine card must be active-unlocked for Suite');
    assert(mockElements['statusCard_editor'].className.includes('active-unlocked'), 'Editor card must be active-unlocked for Suite');
    assert(mockElements['masterLaunchBtn'].href.startsWith('ravn://activate'), 'Master launch button must use ravn://');
    console.log('  ✅ All 5 products unlocked simultaneously for Suite');
    // 4. Test Dynamic Matrix Rendering for Player Pro Standalone
    console.log('\n▶ Test 4: Dynamic Matrix Rendering for PLAYER PRO STANDALONE...');
    client.renderActivationResults({
        productType: 'player',
        plan: 'annual',
        maxDevices: 1,
        activatedCount: 1,
        deviceName: 'Living Room Cinema',
        token: 'TEST-TOKEN-PLAYER'
    }, 'RAVN-PLAY-8KVR-PRO1-VIP9');
    assert(mockElements['statusCard_player'].className.includes('active-unlocked'), 'Player card must be active-unlocked');
    assert(mockElements['statusCard_dm'].className.includes('locked-standalone'), 'DM card must be locked-standalone for Player standalone');
    assert(mockElements['badge_dm'].textContent === 'NOT INCLUDED IN TIER', 'DM badge must say NOT INCLUDED IN TIER');
    assert(mockElements['action_dm'].innerHTML.includes('Get DM Turbo Standalone'), 'DM action must offer DM Turbo standalone');
    assert(mockElements['masterLaunchBtn'].href.startsWith('ravn-player://activate'), 'Master launch button must use ravn-player://');
    console.log('  ✅ Player Pro unlocked, DM Turbo locked with Standalone CTA');
    // 5. Test Dynamic Matrix Rendering for DM Turbo Standalone
    console.log('\n▶ Test 5: Dynamic Matrix Rendering for DM TURBO STANDALONE...');
    client.renderActivationResults({
        productType: 'dm',
        plan: 'lifetime',
        maxDevices: 2,
        activatedCount: 1,
        deviceName: 'Mac Mini Turbo',
        token: 'TEST-TOKEN-DM'
    }, 'RAVN-DM48-TURB-CHB7-PRO8');
    assert(mockElements['statusCard_dm'].className.includes('active-unlocked'), 'DM card must be active-unlocked');
    assert(mockElements['statusCard_player'].className.includes('locked-standalone'), 'Player card must be locked-standalone for DM standalone');
    assert(mockElements['badge_player'].textContent === 'NOT INCLUDED IN TIER', 'Player badge must say NOT INCLUDED IN TIER');
    assert(mockElements['action_player'].innerHTML.includes('Get Player Pro Standalone'), 'Player action must offer Player Pro standalone');
    assert(mockElements['masterLaunchBtn'].href.startsWith('ravn-dm://activate'), 'Master launch button must use ravn-dm://');
    console.log('  ✅ DM Turbo unlocked, Player Pro locked with Standalone CTA');
    // 6. Test Dynamic Matrix Rendering for RAVN Remote Play Standalone
    console.log('\n▶ Test 6: Dynamic Matrix Rendering for RAVN REMOTE PLAY STANDALONE...');
    client.renderActivationResults({
        productType: 'remote',
        plan: 'lifetime',
        maxDevices: 2,
        activatedCount: 1,
        deviceName: 'Apple TV 4K Living Room',
        token: 'TEST-TOKEN-REMOTE'
    }, 'RAVN-REM4-PLAY-4KH1-VIP8');
    assert(mockElements['statusCard_remote'].className.includes('active-unlocked'), 'Remote Play card must be active-unlocked');
    assert(mockElements['statusCard_player'].className.includes('locked-standalone'), 'Player card must be locked-standalone for Remote Play');
    assert(mockElements['statusCard_dm'].className.includes('locked-standalone'), 'DM card must be locked-standalone for Remote Play');
    assert(mockElements['masterLaunchBtn'].href.startsWith('ravnremote://activate'), 'Master launch button must use ravnremote://');
    console.log('  ✅ RAVN Remote Play unlocked, Player Pro & DM Turbo locked with Standalone CTAs');
    console.log('\n🎉 ALL CLIENT-SIDE LOGIC SIMULATION TESTS PASSED!\n');
}
testClientLogic();
