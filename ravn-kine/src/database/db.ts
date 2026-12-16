import mysql from 'mysql2/promise';

export interface DatabaseConfig {
  host: string;
  port: number;
  user: string;
  password?: string;
  database: string;
}

class DatabaseManager {
  private pool: mysql.Pool | null = null;
  private isConnected = false;

  async init(config?: Partial<DatabaseConfig>) {
    const dbConfig = {
      host: process.env.DB_HOST || config?.host || '127.0.0.1',
      port: Number(process.env.DB_PORT || config?.port || 3306),
      user: process.env.DB_USER || config?.user || 'root',
      password: process.env.DB_PASSWORD || config?.password || '',
      database: process.env.DB_NAME || config?.database || 'ravn_kine',
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0
    };

    try {
      this.pool = mysql.createPool(dbConfig);
      const conn = await this.pool.getConnection();
      await conn.ping();
      conn.release();
      this.isConnected = true;
      console.log(`[DatabaseManager] Connected to MySQL database '${dbConfig.database}' on ${dbConfig.host}:${dbConfig.port}`);
    } catch (err: any) {
      this.isConnected = false;
      console.warn(`[DatabaseManager] MySQL connection unavailable (${err.message}). Operating in resilient local storage mode.`);
    }
  }

  isDbConnected(): boolean {
    return this.isConnected;
  }

  getPool(): mysql.Pool | null {
    return this.pool;
  }

  async query<T = any>(sql: string, params?: any[]): Promise<T[]> {
    if (!this.pool || !this.isConnected) {
      return [];
    }
    const [rows] = await this.pool.execute(sql, params);
    return rows as T[];
  }
}

export const db = new DatabaseManager();
