'use strict';
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');

// ── Secrets from environment (never hard-code tokens in source) ──────────────
const SECRET = process.env.WEBHOOK_SECRET || '';
const GH_PAT = process.env.GITHUB_PAT || '';
const DOCKER_USER = process.env.DOCKER_USER || '';
const DOCKER_PASS = process.env.DOCKER_PASS || '';

// ── DB credentials (sourced from environment) ───────────────────────────────
const DB_HOST = process.env.DB_HOST || 'db-c';
const DB_USER = process.env.MYSQL_USER || process.env.DB_USER || 'adminPPS';
const DB_PASS = process.env.MYSQL_PASSWORD || process.env.DB_PASSWORD || '';
const DB_NAME = process.env.MYSQL_DATABASE || process.env.DB_NAME || 'purrfectpalstudiodb';
const BACKUP_DIR = '/backups';

// ── Prevent concurrent deploys & manage logging ──────────────────────────────
let deployInProgress = false;
let deployLogsHistory = [];
let activeStreams = [];
let deployProcess = null;

const fs = require('fs');
const LATEST_LOG = '/app/production-purrfect-pal-studio/admin-app/deploy-latest.log';
const HISTORY_LOG = '/app/production-purrfect-pal-studio/admin-app/deploy-history.log';

function writeDeployLog(line, isStart = false) {
  try {
    fs.mkdirSync('/app/production-purrfect-pal-studio/admin-app', { recursive: true });
    const timestamp = new Date().toISOString();
    const formattedLine = `[${timestamp}] ${line}\n`;
    
    // Append to historical log
    fs.appendFileSync(HISTORY_LOG, formattedLine, 'utf8');
    
    // Write or append to latest log
    if (isStart) {
      fs.writeFileSync(LATEST_LOG, formattedLine, 'utf8');
    } else {
      fs.appendFileSync(LATEST_LOG, formattedLine, 'utf8');
    }
  } catch (err) {
    console.error('[deploy] Error writing to log files:', err.message);
  }
}

function broadcast(eventType, dataText) {
  let chunk = '';
  if (eventType === 'data') {
    chunk = `data: ${dataText}\n\n`;
  } else {
    chunk = `event: ${eventType}\ndata: ${dataText}\n\n`;
  }

  // Limit history size to 2000 lines to prevent memory issues
  if (deployLogsHistory.length > 2000) {
    deployLogsHistory.shift();
  }
  deployLogsHistory.push({ eventType, dataText });

  // Persist line to log files
  writeDeployLog(`[${eventType.toUpperCase()}] ${dataText}`);

  for (const res of activeStreams) {
    try {
      res.write(chunk);
    } catch (err) {
      console.error('[deploy] Error writing to active stream:', err.message);
    }
  }
}

// ── Signature verification & Auth helper ─────────────────────────────────────
function verifySignature(req, body) {
  if (!SECRET) {
    console.error('[deploy] WEBHOOK_SECRET is not configured in environment.');
    return false;
  }
  const signature = req.headers['x-hub-signature-256'] || req.headers['x-webhook-signature'];
  if (!signature) return false;
  const hmac = crypto.createHmac('sha256', SECRET).update(body).digest('hex');
  const expected = `sha256=${hmac}`;
  if (signature.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expected)
  );
}

function isAuthorizedRequest(req, expectedPayload = 'admin-stream') {
  if (!SECRET) {
    console.error('[deploy] WEBHOOK_SECRET is not configured in environment.');
    return false;
  }
  const signature = req.headers['x-hub-signature-256'] || req.headers['x-webhook-signature'];
  const authBearer = req.headers['authorization'];
  
  // Support Bearer token matching SECRET
  if (authBearer && authBearer.startsWith('Bearer ')) {
    const token = authBearer.slice(7).trim();
    if (token.length === SECRET.length && crypto.timingSafeEqual(Buffer.from(token), Buffer.from(SECRET))) {
      return true;
    }
  }
  
  // Support HMAC signature
  if (signature) {
    const hmac = crypto.createHmac('sha256', SECRET).update(expectedPayload).digest('hex');
    const expected = `sha256=${hmac}`;
    if (signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
      return true;
    }
  }
  
  return false;
}

// ── Decide whether to skip deploy (GitHub push events only) ──────────────────
function shouldIgnorePush(payload) {
  if (!payload.commits || !Array.isArray(payload.commits)) return false;
  
  let allSkipped = true;
  for (const commit of payload.commits) {
    const msg = commit.message.toLowerCase();
    if (msg.includes('[skip-deploy]')) {
      continue;
    }
    const allFiles = [
      ...(commit.added || []),
      ...(commit.modified || []),
      ...(commit.removed || []),
    ];
    // If any file is modified outside 'webhook/', we cannot skip the deploy
    if (allFiles.some(f => !f.startsWith('webhook/'))) {
      allSkipped = false;
      break;
    }
  }
  
  if (allSkipped) {
    console.log('[deploy] Skipping: all modified files are in webhook/ or commit is marked [skip-deploy]');
    return true;
  }
  return false;
}

function loadEnvFile(filePath) {
  const fs = require('fs');
  try {
    if (!fs.existsSync(filePath)) return {};
    const content = fs.readFileSync(filePath, 'utf8');
    const env = {};
    content.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      const idx = trimmed.indexOf('=');
      if (idx === -1) return;
      const key = trimmed.substring(0, idx).trim();
      let val = trimmed.substring(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.substring(1, val.length - 1);
      }
      env[key] = val;
    });
    return env;
  } catch (err) {
    console.error('[deploy] Error loading env file:', err.message);
    return {};
  }
}

// ── Build the deploy shell script arguments ───────────────────────────────────
//
//  Strategy (database-safe rolling update):
//  1. mysqldump backup BEFORE pulling anything.
//  2. Validate backup is non-empty.
//  3. Snapshot the mysql_data Docker volume as a compressed tarball.
//  4. Pull latest code from GitHub.
//  5. Pull new Docker images.
//  6. Restart ONLY non-db services so mysql_data volume is never recreated.
//
function buildDeployScript() {
  const localEnv = loadEnvFile('/app/production-purrfect-pal-studio/.env');
  const dockerUser = localEnv.DOCKER_USER || DOCKER_USER;
  const dockerPass = localEnv.DOCKER_PASS || DOCKER_PASS;
  const dbUser = localEnv.MYSQL_USER || localEnv.DB_USER || DB_USER;
  const dbPass = localEnv.MYSQL_PASSWORD || localEnv.DB_PASSWORD || DB_PASS;
  const dbName = localEnv.MYSQL_DATABASE || localEnv.DB_NAME || DB_NAME;

  const dockerLogin = dockerPass
    ? `echo "${dockerPass}" | docker login -u "${dockerUser}" --password-stdin`
    : `docker logout || true`;

  const repoUrl = GH_PAT
    ? `https://${GH_PAT}@github.com/Manoj-Shrees/production-purrfect-pal-studio.git`
    : `https://github.com/Manoj-Shrees/production-purrfect-pal-studio.git`;

  // Return as inline script string for /bin/sh -c
  return `
set -e

echo "[deploy] ── Step 1: Database backup ──────────────────────────────"
TS=$(date +%F_%H-%M-%S)
BACKUP_SQL="${BACKUP_DIR}/db_backup_$TS.sql"
docker exec ${DB_HOST} mysqldump \\
  -u ${dbUser} --password='${dbPass}' \\
  --single-transaction \\
  --no-tablespaces \\
  --routines \\
  --triggers \\
  ${dbName} > "$BACKUP_SQL"
BACKUP_BYTES=$(stat -c%s "$BACKUP_SQL" 2>/dev/null || stat -f%z "$BACKUP_SQL")
echo "[deploy] DB dump size: $BACKUP_BYTES bytes"
[ "$BACKUP_BYTES" -gt 1000 ] || (echo "[deploy] ERROR: DB backup is empty — aborting deploy!" && rm -f "$BACKUP_SQL" && exit 1)
gzip "$BACKUP_SQL"
echo "[deploy] DB backup saved: $BACKUP_SQL.gz"

echo "[deploy] ── Step 2: Volume snapshot ───────────────────────────────"
VOLUME_NAME=$(docker volume ls -q --filter name=mysql_data | head -n 1 || echo "production-purrfect-pal-studio_mysql_data")
docker run --rm \\
  -v "$VOLUME_NAME":/volume:ro \\
  -v ${BACKUP_DIR}:/backup \\
  busybox \\
  tar czf /backup/volume_backup_$TS.tar.gz -C /volume .
echo "[deploy] Volume snapshot saved."

echo "[deploy] ── Step 3: Pull latest code ──────────────────────────────"
cd /app/production-purrfect-pal-studio
git remote set-url origin "${repoUrl}"
git fetch origin main
git reset --hard origin/main

echo "[deploy] ── Step 4: Ensure Nginx SSL certificates are bootstrapped ─"
chmod +x ./init-certs.sh
SKIP_SERVICE_REBUILD=1 ./init-certs.sh

# Reload nginx immediately if healthy so static/config routing fixes apply right away
docker exec nginx-proxy nginx -t >/dev/null 2>&1 && docker exec nginx-proxy nginx -s reload || true

echo "[deploy] ── Step 5: Pull Docker images ────────────────────────────"
${dockerLogin}
docker compose pull db backend-1 backend-2 ravn-redis nginx

echo "[deploy] ── Step 5: Rolling zero-downtime restart (DB preserved) ───────"
# First: ensure db and ravn-redis are running, never recreate db (preserves mysql_data volume)
docker compose up -d --no-recreate db ravn-redis

# Rolling update: recreate backend-1 first so backend-2 keeps processing active requests & stream logs
docker compose up -d --force-recreate --no-deps backend-1
sleep 5

# Recreate backend-2 once backend-1 is online
docker compose up -d --force-recreate --no-deps backend-2
sleep 3

# Rebuild and recreate Ravn suite microservices before nginx reloads upstream DNS
docker compose up -d --build --force-recreate --no-deps ravn-api
docker compose up -d --build --force-recreate --no-deps ravn-player-server
docker compose up -d --build --force-recreate --no-deps ravn-kine
sleep 4

# Recreate nginx after all upstream containers (including ravn-player-server & ravn-kine) are registered
docker compose up -d --force-recreate --no-deps nginx
sleep 3

# Ensure certbot container is up-to-date and immediately verifies/renews expired or <7d origin TLS certs
docker compose up -d --build --force-recreate --no-deps certbot || true

echo "[deploy] ── Step 6: Run SMTP diagnostics inside container ─────────"
ACTIVE_CONTAINER=$(docker ps --format '{{.Names}}' | grep backend-c | head -n 1 || echo "backend-c-1")
docker exec "$ACTIVE_CONTAINER" node -e "
import('./src/middleware/emailTransporter.js').then(async (mod) => {
  const createTransporter = mod.createEmailTransporter || mod.default?.createEmailTransporter || mod.default;
  if (typeof createTransporter !== 'function') {
    console.log('[SMTP] Note: createEmailTransporter function not found in module');
    return;
  }
  const transporter = createTransporter();
  try {
    console.log('[SMTP] Verifying SMTP connection...');
    await transporter.verify();
    console.log('[SMTP] ✅ SMTP_OK: Connection verified successfully');
  } catch (err) {
    console.error('[SMTP] ⚠️ SMTP_FAIL:', err.message);
  }
}).catch(err => {
  console.error('[SMTP] ⚠️ SMTP diagnostic error:', err.message);
});
" 2>&1 || true

echo "[deploy] ── Deploy complete ─────────────────────────────────────────"
`.trim();
}

// ── Run deploy ────────────────────────────────────────────────────────────────
function runDeploy() {
  if (deployInProgress) {
    return;
  }

  deployInProgress = true;
  deployLogsHistory = []; // Clear old logs when starting a new deploy

  console.log('[deploy] Starting deployment sequence...');
  writeDeployLog('=== NEW DEPLOYMENT ATTEMPT ===', true);
  broadcast('data', '[deploy] 🚀 Starting deployment sequence...');

  const script = buildDeployScript();
  deployProcess = spawn('/bin/sh', ['-c', script], {
    env: { ...process.env, FORCE_COLOR: '0' },
  });

  // Stream stdout lines
  let stdoutBuf = '';
  deployProcess.stdout.on('data', chunk => {
    stdoutBuf += chunk.toString();
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop(); // keep partial line in buffer
    for (const line of lines) {
      if (line.trim()) {
        broadcast('data', line);
      }
    }
  });

  // Stream stderr lines (docker pull outputs to stderr)
  let stderrBuf = '';
  deployProcess.stderr.on('data', chunk => {
    stderrBuf += chunk.toString();
    const lines = stderrBuf.split('\n');
    stderrBuf = lines.pop();
    for (const line of lines) {
      if (line.trim()) {
        broadcast('data', `[stderr] ${line}`);
      }
    }
  });

  deployProcess.on('close', (code) => {
    // Flush remaining buffered output
    if (stdoutBuf.trim()) broadcast('data', stdoutBuf);
    if (stderrBuf.trim()) broadcast('data', `[stderr] ${stderrBuf}`);

    deployInProgress = false;
    deployProcess = null;

    if (code === 0) {
      console.log('[deploy] SUCCESS');
      broadcast('data', '[deploy] ✅ All steps completed successfully!');
      broadcast('done', 'success');
    } else {
      console.error(`[deploy] FAILED with exit code ${code}`);
      broadcast('data', `[deploy] ❌ Deploy script exited with code ${code}`);
      broadcast('error', `exit_${code}`);
    }

    // Close all streams connected for this deployment run
    const streamsToClose = [...activeStreams];
    activeStreams = [];
    for (const res of streamsToClose) {
      try {
        res.end();
      } catch (err) {
        console.error('[deploy] Error ending client stream:', err.message);
      }
    }
  });

  deployProcess.on('error', (err) => {
    deployInProgress = false;
    deployProcess = null;
    console.error('[deploy] Spawn error:', err);
    broadcast('data', `[deploy] ❌ Failed to spawn deploy process: ${err.message}`);
    broadcast('error', 'spawn_failed');

    const streamsToClose = [...activeStreams];
    activeStreams = [];
    for (const res of streamsToClose) {
      try {
        res.end();
      } catch (err) {
        console.error('[deploy] Error ending client stream on error:', err.message);
      }
    }
  });
}

// ── Keep-alive heartbeat interval to prevent TCP socket drop / socket hang up ──
setInterval(() => {
  if (activeStreams.length > 0) {
    for (const res of activeStreams) {
      try {
        res.write(': heartbeat\n\n');
      } catch (_) {}
    }
  }
}, 5000);

// ── HTTP server ───────────────────────────────────────────────────────────────
const server = http.createServer((req, res) => {
  // Normalize the URL path by stripping query parameters and trailing slashes
  const urlPath = req.url.split('?')[0].replace(/\/$/, '') || '/';
  console.log(`[deploy] 📥 Incoming request: ${req.method} ${req.url} (resolved path: ${urlPath})`);

  // ── POST /deploy — Webhook trigger (GitHub or direct API) ───────────────────
  if (req.method === 'POST' && urlPath === '/deploy') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {

      if (!verifySignature(req, body)) {
        console.warn('[deploy] Rejected POST /deploy: invalid HMAC signature.');
        res.writeHead(403);
        return res.end('Forbidden: Invalid signature');
      }

      let payload = {};
      try {
        if (body.trim()) {
          payload = JSON.parse(body);
        }
      } catch (e) {
        // Fallback for non-JSON payloads
      }

      if (shouldIgnorePush(payload)) {
        res.writeHead(200);
        return res.end('Ignored: commit skipped');
      }

      if (deployInProgress) {
        console.warn('[deploy] Rejected POST /deploy: deployment is already in progress.');
        res.writeHead(409);
        return res.end('Conflict: deployment already in progress');
      }

      console.log('[deploy] Deploy requested via POST /deploy — starting execution...');
      res.writeHead(200);
      res.end('Deploy triggered');

      runDeploy();
    });

  // ── GET /deploy-stream — SSE logging endpoint ──────────────────────────────
  } else if (req.method === 'GET' && urlPath === '/deploy-stream') {

    if (!isAuthorizedRequest(req, 'admin-stream')) {
      console.warn('[deploy] GET /deploy-stream rejected: unauthorized.');
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      return res.end('Forbidden: Invalid token or signature');
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'X-Accel-Buffering': 'no'
    });

    // Write all buffered log history to catch this client up
    for (const log of deployLogsHistory) {
      let chunk = '';
      if (log.eventType === 'data') {
        chunk = `data: ${log.dataText}\n\n`;
      } else {
        chunk = `event: ${log.eventType}\ndata: ${log.dataText}\n\n`;
      }
      res.write(chunk);
    }

    if (deployInProgress) {
      // Stream is in progress, just add to active listeners
      activeStreams.push(res);
    } else {
      // No active deploy, start a new deployment and add client to active streams
      activeStreams.push(res);
      runDeploy();
    }

    res.on('close', () => {
      activeStreams = activeStreams.filter(s => s !== res);
      console.log(`[deploy] SSE stream client disconnected. Remaining active streams: ${activeStreams.length}`);
    });

  // ── GET /deploy-status ─────────────────────────────────────────────────────
  } else if (req.method === 'GET' && urlPath === '/deploy-status') {
    if (!isAuthorizedRequest(req, 'deploy-status')) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: false, error: 'Forbidden: Unauthorized request' }));
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ inProgress: deployInProgress, logs: deployLogsHistory }));

  // ── GET /active-slot ───────────────────────────────────────────────────────
  } else if (req.method === 'GET' && urlPath === '/active-slot') {
    if (!isAuthorizedRequest(req, 'active-slot')) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: false, error: 'Forbidden: Unauthorized request' }));
    }
    const fs = require('fs');
    const CONF_PATH = '/app/production-purrfect-pal-studio/nginx/conf.d/active_backend.conf';
    try {
      if (!fs.existsSync(CONF_PATH)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true, active: 'backend-1' }));
      }
      const content = fs.readFileSync(CONF_PATH, 'utf8');
      const backend2Active = /^\s*server\s+backend-2:8080;/m.test(content) && !/^\s*#\s*server\s+backend-2:8080;/m.test(content);
      const activeSlot = backend2Active ? 'backend-2' : 'backend-1';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, active: activeSlot }));
    } catch (err) {
      console.error('[deploy] Error reading active slot:', err.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err.message }));
    }

  // ── POST /switch-slot ──────────────────────────────────────────────────────
  } else if (req.method === 'POST' && urlPath === '/switch-slot') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      if (!verifySignature(req, body) && !isAuthorizedRequest(req, 'switch-slot')) {
        console.warn('[deploy] Rejected POST /switch-slot: unauthorized.');
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, error: 'Forbidden: Invalid signature or token' }));
      }

      const fs = require('fs');
      const { exec } = require('child_process');
      const CONF_PATH = '/app/production-purrfect-pal-studio/nginx/conf.d/active_backend.conf';
      try {
        let content = '';
        if (fs.existsSync(CONF_PATH)) {
          content = fs.readFileSync(CONF_PATH, 'utf8');
        }
        const backend2Active = /^\s*server\s+backend-2:8080;/m.test(content) && !/^\s*#\s*server\s+backend-2:8080;/m.test(content);
        const currentSlot = backend2Active ? 'backend-2' : 'backend-1';
        const newSlot = currentSlot === 'backend-1' ? 'backend-2' : 'backend-1';
        
        let newConfig = '';
        if (newSlot === 'backend-1') {
          newConfig = `# Active upstream configuration — blue slot
upstream backend {
    server backend-1:8080;
    # server backend-2:8080;
    keepalive 32;
}
`;
        } else {
          newConfig = `# Active upstream configuration — green slot
upstream backend {
    # server backend-1:8080;
    server backend-2:8080;
    keepalive 32;
}
`;
        }
        fs.writeFileSync(CONF_PATH, newConfig, 'utf8');
        
        // Reload Nginx — try docker exec first, fall back to docker kill -s HUP
        const reloadCmd = `docker exec nginx-proxy nginx -s reload 2>&1 || docker kill -s HUP nginx-proxy 2>&1`;
        exec(reloadCmd, { timeout: 15000 }, (err, stdout, stderr) => {
          const combinedOut = [stdout, stderr].filter(Boolean).join(' ').trim();
          if (err) {
            const detail = combinedOut || err.message;
            console.error('[deploy] Failed to reload Nginx:', detail);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({
              success: false,
              error: `Nginx reload failed: ${detail}.`
            }));
          }
          console.log('[deploy] Nginx reloaded successfully. Output:', combinedOut || '(none)');
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            success: true,
            active: newSlot,
            message: `Successfully redirected client traffic to ${newSlot}`
          }));
        });
      } catch (err) {
        console.error('[deploy] Error switching active slot:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });

  // ── POST /docker-login ─────────────────────────────────────────────────────
  } else if (req.method === 'POST' && urlPath === '/docker-login') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      if (!verifySignature(req, body) && !isAuthorizedRequest(req, 'docker-login')) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, error: 'Unauthorized' }));
      }
      try {
        const { username, secret } = JSON.parse(body || '{}');
        if (!username || !secret || typeof username !== 'string' || typeof secret !== 'string') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ success: false, error: 'Valid username and secret are required' }));
        }

        // Perform live Docker login verification using spawn with direct stdin piping (safe against injection)
        const loginProc = spawn('docker', ['login', '-u', username, '--password-stdin']);
        let procOutput = '';

        loginProc.stdout.on('data', d => { procOutput += d.toString(); });
        loginProc.stderr.on('data', d => { procOutput += d.toString(); });

        loginProc.stdin.write(secret + '\n');
        loginProc.stdin.end();

        loginProc.on('close', (code) => {
          const output = procOutput.trim();
          if (code !== 0 || output.includes('Error') || output.includes('incorrect') || output.includes('unauthorized')) {
            console.error('[deploy] Docker login verification failed:', output);
            res.writeHead(400, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({
              success: false,
              error: `Docker Hub authentication failed: ${output || 'Invalid credentials'}`
            }));
          }

          console.log('[deploy] Docker login verified successfully with Docker Registry.');

          const fs = require('fs');
          const envPath = '/app/production-purrfect-pal-studio/.env';
          let envContent = '';
          if (fs.existsSync(envPath)) {
            envContent = fs.readFileSync(envPath, 'utf8');
          }

          let lines = envContent.split('\n');
          let userSet = false;
          let passSet = false;

          lines = lines.map(line => {
            const trimmed = line.trim();
            if (trimmed.startsWith('DOCKER_USER=')) {
              userSet = true;
              return `DOCKER_USER=${username}`;
            }
            if (trimmed.startsWith('DOCKER_PASS=')) {
              passSet = true;
              return `DOCKER_PASS=${secret}`;
            }
            return line;
          });

          if (!userSet) lines.push(`DOCKER_USER=${username}`);
          if (!passSet) lines.push(`DOCKER_PASS=${secret}`);

          fs.writeFileSync(envPath, lines.join('\n'), 'utf8');
          console.log('[deploy] Valid Docker credentials saved to .env.');

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            success: true,
            message: 'Docker Hub credentials verified and saved successfully!'
          }));
        });

        loginProc.on('error', (err) => {
          console.error('[deploy] Error executing docker login process:', err.message);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: err.message }));
        });
      } catch (err) {
        console.error('[deploy] Error updating docker login:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });

  // ── Docker Management Proxy (Internal) ──────────────────────────────────
  } else if (urlPath.startsWith('/docker/')) {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      if (!isAuthorizedRequest(req, body || '')) {
        console.warn('[deploy] Rejected Docker proxy request: unauthorized.');
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, error: 'Forbidden: Invalid token or signature' }));
      }

      const subPath = req.url.slice('/docker'.length);
      // Security: Strictly enforce container operations only
      if (!subPath.startsWith('/containers')) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: false, error: 'Forbidden: Only container operations permitted' }));
      }

      try {
        const queryHostDocker = (dockerPath, method, postData) => {
          return new Promise((resolve, reject) => {
            const reqOpts = {
              socketPath: '/var/run/docker.sock',
              path: dockerPath,
              method: method,
              headers: {
                'Content-Type': 'application/json',
              }
            };
            if (postData) {
              reqOpts.headers['Content-Length'] = Buffer.byteLength(postData);
            }
            const proxyReq = http.request(reqOpts, (proxyRes) => {
              const chunks = [];
              proxyRes.on('data', c => { chunks.push(c); });
              proxyRes.on('end', () => {
                const rawBuffer = Buffer.concat(chunks);
                if (proxyRes.statusCode >= 200 && proxyRes.statusCode < 300) {
                  if (dockerPath.includes('/logs')) {
                    let offset = 0;
                    let output = '';
                    while (offset < rawBuffer.length) {
                      if (offset + 8 > rawBuffer.length) break;
                      const size = rawBuffer.readUInt32BE(offset + 4);
                      if (offset + 8 + size > rawBuffer.length) break;
                      output += rawBuffer.toString('utf8', offset + 8, offset + 8 + size);
                      offset += 8 + size;
                    }
                    return resolve({ statusCode: 200, contentType: 'text/plain', body: output || rawBuffer.toString('utf8') });
                  }
                  return resolve({ statusCode: proxyRes.statusCode, contentType: 'application/json', body: rawBuffer.toString('utf8') });
                } else {
                  return resolve({ statusCode: proxyRes.statusCode, contentType: 'application/json', body: rawBuffer.toString('utf8') });
                }
              });
            });
            proxyReq.setTimeout(10000, () => {
              proxyReq.destroy(new Error('Docker daemon request timeout'));
            });
            proxyReq.on('error', reject);
            if (postData) proxyReq.write(postData);
            proxyReq.end();
          });
        };

        const result = await queryHostDocker(subPath, req.method, body || null);
        res.writeHead(result.statusCode, { 'Content-Type': result.contentType });
        res.end(result.body);
      } catch (dockerErr) {
        console.error('[deploy] Error querying Docker socket:', dockerErr.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: dockerErr.message }));
      }
    });

  // ── GET /health ────────────────────────────────────────────────────────────
  } else if (req.method === 'GET' && urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OK');

  } else {
    res.writeHead(404);
    res.end('Not Found');
  }

}).listen(3000, '0.0.0.0', () => console.log('[deploy] Webhook listener ready on port 3000'));
