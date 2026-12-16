#!/bin/sh
set -e

# ── Update & Rebuild ravn-api and sync licenses if docker is running ─────────
if command -v docker >/dev/null 2>&1; then
  echo "[init-certs] Ensuring database compatibility and provisioning licenses..."
  TARGET_DB="purrfectpalstudiodb"
  if [ -f .env ]; then
    ENV_DB=$( (grep -E '^MYSQL_DATABASE=' .env || true) | head -n 1 | cut -d '=' -f2- | tr -d "\"'\r ")
    [ -n "$ENV_DB" ] && TARGET_DB="$ENV_DB"
  fi
  for DB in "$TARGET_DB"; do
    docker exec db-c mysql --force -u adminPPS -p'Toor@PPS@77admin*' $DB << 'EOF' || true
ALTER TABLE licenses ADD COLUMN product_type ENUM('suite', 'player', 'dm', 'remote', 'kine', 'editor') NOT NULL DEFAULT 'suite';
ALTER TABLE licenses MODIFY COLUMN plan_type ENUM('monthly', 'annual', 'lifetime', 'family', 'trial', 'proplus_monthly', 'proplus_annual') NOT NULL DEFAULT 'monthly';
ALTER TABLE licenses ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

INSERT INTO customers (id, email, name)
VALUES 
  ('cust_keshar_rai', 'keesshhaarr1234@gmail.com', 'Keshar Rai'),
  ('cust_suwas_vip', 'suwasmgr77@gmail.com', 'Suwas'),
  ('cust_manoj_shrees', 'manojshrees77@gmail.com', 'Manoj Shrees')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO licenses (
  id, license_key, customer_id, subscription_id, product_type, plan_type,
  status, max_activations, signature, signed_payload, issued_at, expires_at
) VALUES 
  ('lic_keshar_rai', 'RAVN-2LBM-ZJ9Y-RJX9-96UK', 'cust_keshar_rai', NULL, 'suite', 'lifetime', 'active', 5, 'JKXss/wAdUlgFgZqmkZn4A9v33HH87t7NjWAXftIsT8L3oz3vGZTZsyce77YelX4t3UFj65ZwhGQwBhYWxDfDw==', 'key=RAVN-2LBM-ZJ9Y-RJX9-96UK|email=keesshhaarr1234@gmail.com|prod=suite|plan=lifetime|maxDevices=5|issuedAt=2026-12-02T09:30:00.000Z|expiresAt=never', NOW(), NULL),
  ('lic_suwas_vip', 'RAVN-ELA3-HGBR-74PZ-D78R', 'cust_suwas_vip', NULL, 'suite', 'lifetime', 'active', 5, 'u0aKvGC01UFjAVn8ZiHiL/q9kj5gEI9rJWAM32Y6fPtQNs7DUlYqac166zID9EI5GNBDx5IuTwRxX6EUCawWCA==', 'key=RAVN-ELA3-HGBR-74PZ-D78R|email=suwasmgr77@gmail.com|prod=suite|plan=lifetime|maxDevices=5|issuedAt=2026-12-02T09:30:00.000Z|expiresAt=never', NOW(), NULL),
  ('lic_manoj_shrees', 'RAVN-7UGF-E896-NC3A-PW2M', 'cust_manoj_shrees', NULL, 'suite', 'lifetime', 'active', 5, 'JRF3vA71xgPxa2c6KooQfRtC2LgZXffZpKmgzNebEwGWPOSrwPZJLCqrOV6J52wrmlFLOc2M6yU0FBMtlXqzCA==', 'key=RAVN-7UGF-E896-NC3A-PW2M|email=manojshrees77@gmail.com|prod=suite|plan=lifetime|maxDevices=5|issuedAt=2026-12-02T09:30:00.000Z|expiresAt=never', NOW(), NULL)
ON DUPLICATE KEY UPDATE product_type = VALUES(product_type), status = 'active', max_activations = VALUES(max_activations), signature = VALUES(signature), signed_payload = VALUES(signed_payload), expires_at = VALUES(expires_at);
EOF
  done

  if [ "${SKIP_SERVICE_REBUILD:-0}" != "1" ]; then
    echo "[init-certs] Rebuilding ravn-api and ravn-player-server containers with latest code..."
    docker compose up -d --build --force-recreate --no-deps ravn-api ravn-player-server || true
  fi
fi

CERT_DIR="./letsencrypt/live/purrfectpal.studio"

if [ -f "$CERT_DIR/fullchain.pem" ] && [ -f "$CERT_DIR/privkey.pem" ]; then
  echo "[init-certs] Certificate already exists — skipping dummy generation."
  exit 0
fi

echo "[init-certs] No certificate found. Creating self-signed dummy so Nginx can start..."
if [ -L "$CERT_DIR" ] || { [ -e "$CERT_DIR" ] && [ ! -d "$CERT_DIR" ]; }; then
  rm -rf "$CERT_DIR"
fi
mkdir -p "$CERT_DIR"
rm -f "$CERT_DIR/privkey.pem" "$CERT_DIR/fullchain.pem" "$CERT_DIR/cert.pem" "$CERT_DIR/chain.pem"

openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
  -keyout "$CERT_DIR/privkey.pem" \
  -out    "$CERT_DIR/fullchain.pem" \
  -subj   "/CN=purrfectpal.studio" \
  -addext "subjectAltName=DNS:purrfectpal.studio,DNS:www.purrfectpal.studio,DNS:ravn.purrfectpal.studio,DNS:www.ravn.purrfectpal.studio,DNS:admin.purrfectpal.studio,DNS:artist.purrfectpal.studio,DNS:promotions.purrfectpal.studio"

echo "[init-certs] ✅ Dummy certificate written to $CERT_DIR"
