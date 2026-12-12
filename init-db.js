const path = require('path');
const fs = require('fs');
const sqlite = require('node:sqlite');

const Database = sqlite.Database ?? sqlite.DatabaseSync;

function initDb() {
  const dbPath = path.join(__dirname, 'testbaan.db');
  const schemaPath = path.join(__dirname, 'schema.sql');
  const isNew = !fs.existsSync(dbPath) || fs.statSync(dbPath).size === 0;

  const db = new Database(dbPath);
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  if (isNew && fs.existsSync(schemaPath)) {
    console.log('⏳ در حال اجرای schema.sql...');
    try {
      db.exec(fs.readFileSync(schemaPath, 'utf8'));
    } catch (err) {
      console.error('⚠️ خطا در اجرای schema.sql، در حال اعمال ساختار پایه:', err.message);
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, first_name TEXT, last_name TEXT, role TEXT NOT NULL DEFAULT 'user', session_token TEXT, password_hash TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS books (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS otps (id TEXT PRIMARY KEY, email TEXT NOT NULL, code TEXT NOT NULL, expires_at DATETIME NOT NULL);
    CREATE TABLE IF NOT EXISTS answer_sheets (id TEXT PRIMARY KEY, book_id TEXT NOT NULL, title TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'practice', duration_minutes INTEGER, start_question_number INTEGER NOT NULL DEFAULT 1, total_questions INTEGER NOT NULL, correct_keys TEXT NOT NULL, sort_order INTEGER DEFAULT 0, subjects_map TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS user_permissions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, answer_sheet_id TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (answer_sheet_id) REFERENCES answer_sheets(id) ON DELETE CASCADE, UNIQUE(user_id, answer_sheet_id));
    CREATE TABLE IF NOT EXISTS user_submissions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, answer_sheet_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'in_progress', score_percentage REAL, version INTEGER DEFAULT 1, user_answers TEXT, completed_at DATETIME, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (answer_sheet_id) REFERENCES answer_sheets(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS user_sheet_progress (user_id TEXT NOT NULL, answer_sheet_id TEXT NOT NULL, draft_answers TEXT, question_flags TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, answer_sheet_id), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY (answer_sheet_id) REFERENCES answer_sheets(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS user_tags (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE);
  `);

  db.close();
  console.log('✅ دیتابیس testbaan.db با موفقیت ساخته و بررسی شد!');
}

try {
  initDb();
} catch (err) {
  console.error('❌ خطا در ساخت دیتابیس:', err);
  process.exit(1);
}