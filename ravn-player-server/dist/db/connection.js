"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDbPool = getDbPool;
exports.initDatabase = initDatabase;
const promise_1 = __importDefault(require("mysql2/promise"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const config_1 = require("../config");
let pool;
function getDbPool() {
    if (!pool) {
        pool = promise_1.default.createPool({
            host: config_1.config.db.host,
            port: config_1.config.db.port,
            user: config_1.config.db.user,
            password: config_1.config.db.password,
            database: config_1.config.db.database,
            waitForConnections: true,
            connectionLimit: config_1.config.db.connectionLimit,
            queueLimit: 0,
            multipleStatements: true
        });
    }
    return pool;
}
function findSchemaSqlPath() {
    const candidates = [
        path_1.default.join(__dirname, 'schema.sql'),
        path_1.default.resolve(__dirname, '../../src/db/schema.sql')
    ];
    for (const candidate of candidates) {
        if (fs_1.default.existsSync(candidate)) {
            return candidate;
        }
    }
    return null;
}
async function initDatabase() {
    const db = getDbPool();
    try {
        await db.query('SELECT 1 + 1 AS solution');
        console.log(`✅ MySQL Database (${config_1.config.db.database}) connected successfully.`);
        const schemaPath = findSchemaSqlPath();
        if (schemaPath) {
            const schemaSql = fs_1.default.readFileSync(schemaPath, 'utf-8');
            await db.query(schemaSql);
            console.log('✅ Ravn Player MySQL schema tables verified / initialized.');
        }
        // Seed default studio account and uploads library so FK/default inserts always succeed
        await db.query(`INSERT IGNORE INTO ravn_users (id, username, email, password_hash, role)
       VALUES ('default_user', 'purrfect_studio', 'studio@purrfectpal.studio', 'managed_by_admin_key', 'admin')`).catch(() => null);
        await db.query(`INSERT IGNORE INTO ravn_libraries (id, user_id, name, type, folder_path, is_public)
       VALUES ('lib_purrfect_uploads', 'default_user', 'Purrfect Pal Studio Uploads', 'movies', ?, 1)`, [config_1.config.storage.uploadDir]).catch(() => null);
    }
    catch (err) {
        console.warn('⚠️ MySQL initialization note:', err.message);
    }
}
