import path from 'path';
import fs from 'fs';

let localSqliteInstance: any = null;

// اسکیمای پایه توکار برای اطمینان از ساخت جداول حتی بدون وجود schema.sql
const FALLBACK_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    first_name TEXT,
    last_name TEXT,
    role TEXT NOT NULL DEFAULT 'user',
    session_token TEXT,
    password_hash TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS books (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS otps (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    code TEXT NOT NULL,
    expires_at DATETIME NOT NULL
);
CREATE TABLE IF NOT EXISTS answer_sheets (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL,
    title TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'practice',
    duration_minutes INTEGER,
    start_question_number INTEGER NOT NULL DEFAULT 1,
    total_questions INTEGER NOT NULL,
    correct_keys TEXT NOT NULL,
    sort_order INTEGER DEFAULT 0,
    subjects_map TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS user_permissions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    answer_sheet_id TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (answer_sheet_id) REFERENCES answer_sheets(id) ON DELETE CASCADE,
    UNIQUE(user_id, answer_sheet_id)
);
CREATE TABLE IF NOT EXISTS user_submissions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    answer_sheet_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'in_progress',
    score_percentage REAL,
    version INTEGER DEFAULT 1,
    user_answers TEXT,
    completed_at DATETIME,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (answer_sheet_id) REFERENCES answer_sheets(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS user_sheet_progress (
    user_id TEXT NOT NULL,
    answer_sheet_id TEXT NOT NULL,
    draft_answers TEXT,
    question_flags TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, answer_sheet_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (answer_sheet_id) REFERENCES answer_sheets(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS user_tags (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
`;

function getLocalSqliteDatabase() {
  if (localSqliteInstance) return localSqliteInstance;

  // استفاده از getBuiltinModule تا باندلرهای کلودفلر و Next.js درگیر node:sqlite نشوند
  const sqlite = (process as any).getBuiltinModule?.('node:sqlite');
  if (!sqlite) {
    throw new Error('ماژول node:sqlite در این نسخه Node.js یافت نشد (نیازمند Node.js 22.13 به بالا).');
  }

  const Database = sqlite.Database ?? sqlite.DatabaseSync;
  const dbPath = path.join(process.cwd(), 'testbaan.db');
  const isNewOrEmptyDb = !fs.existsSync(dbPath) || fs.statSync(dbPath).size === 0;

  const db = new Database(dbPath);
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  if (isNewOrEmptyDb) {
    console.log('📦 در حال ایجاد و مقداردهی اولیه دیتابیس داخلی node:sqlite...');
    const schemaPath = path.join(process.cwd(), 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      try {
        const schemaSql = fs.readFileSync(schemaPath, 'utf8');
        db.exec(schemaSql);
      } catch (err) {
        console.error('⚠️ خطا در اجرای schema.sql، در حال استفاده از اسکیمای پایه:', err);
      }
    }
    db.exec(FALLBACK_SCHEMA_SQL);
    console.log('✅ دیتابیس testbaan.db با موفقیت ساخته شد.');
  }

  localSqliteInstance = db;
  return db;
}

function sanitizeParams(params: any[]) {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

function createD1Adapter(sqliteDb: any) {
  return {
    prepare(query: string) {
      const createStatementWrapper = (boundParams: any[] = []) => ({
        bind(...params: any[]) {
          return createStatementWrapper(params);
        },
        async all() {
          const stmt = sqliteDb.prepare(query);
          const results = stmt.all(...sanitizeParams(boundParams));
          return { results };
        },
        async run() {
          const stmt = sqliteDb.prepare(query);
          const info = stmt.run(...sanitizeParams(boundParams));
          return {
            success: true,
            meta: {
              changes: Number(info.changes),
              last_row_id: info.lastInsertRowid !== undefined ? Number(info.lastInsertRowid) : undefined
            }
          };
        },
        async first(col?: string) {
          const stmt = sqliteDb.prepare(query);
          const row = stmt.get(...sanitizeParams(boundParams));
          if (!row) return null;
          if (col) return (row as any)[col];
          return row;
        }
      });
      return createStatementWrapper();
    }
  };
}

export async function getEnv(): Promise<Record<string, any>> {
  try {
    if (typeof (globalThis as any).WebSocketPair !== 'undefined' || (process.env as any).CLOUDFLARE_WORKER) {
      const { getCloudflareContext } = await import('@opennextjs/cloudflare');
      const ctx = await getCloudflareContext();
      if (ctx && ctx.env) return ctx.env;
    }
  } catch {}
  return process.env;
}

export async function getDb() {
  try {
    const env = await getEnv();
    if (env && env.testbaan_db) {
      return env.testbaan_db;
    }
  } catch {}

  const localDb = getLocalSqliteDatabase();
  return createD1Adapter(localDb);
}