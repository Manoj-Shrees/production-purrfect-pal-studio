import mysql, { Pool } from 'mysql2/promise';
import fs from 'fs';
import path from 'path';
import { config } from '../config';

let pool: Pool;

export function getDbPool(): Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
      waitForConnections: true,
      connectionLimit: config.db.connectionLimit,
      queueLimit: 0,
      multipleStatements: true
    });
  }
  return pool;
}

function findSchemaSqlPath(): string | null {
  const candidates = [
    path.join(__dirname, 'schema.sql'),
    path.resolve(__dirname, '../../src/db/schema.sql')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export async function initDatabase(): Promise<void> {
  const db = getDbPool();
  try {
    await db.query('SELECT 1 + 1 AS solution');
    console.log(`✅ MySQL Database (${config.db.database}) connected successfully.`);

    const schemaPath = findSchemaSqlPath();
    if (schemaPath) {
      const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
      await db.query(schemaSql);
      console.log('✅ Ravn Player MySQL schema tables verified / initialized.');
    }

    // Seed default studio account and uploads library so FK/default inserts always succeed
    await db.query(
      `INSERT IGNORE INTO ravn_users (id, username, email, password_hash, role)
       VALUES ('default_user', 'purrfect_studio', 'studio@purrfectpal.studio', 'managed_by_admin_key', 'admin')`
    ).catch(() => null);

    await db.query(
      `INSERT IGNORE INTO ravn_libraries (id, user_id, name, type, folder_path, is_public)
       VALUES ('lib_purrfect_uploads', 'default_user', 'Purrfect Pal Studio Uploads', 'movies', ?, 1)`,
      [config.storage.uploadDir]
    ).catch(() => null);
  } catch (err) {
    console.warn('⚠️ MySQL initialization note:', (err as Error).message);
  }
}
