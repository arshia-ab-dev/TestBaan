const fs = require('fs');
const path = require('path');
const sqlite = require('node:sqlite');

const Database = sqlite.Database ?? sqlite.DatabaseSync;

function escapeSqlValue(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number' || typeof val === 'bigint') return String(val);
  return `'${String(val).replace(/'/g, "''")}'`;
}

function exportLocalDb() {
  const dbFile = path.join(__dirname, 'testbaan.db');
  const outFile = path.join(__dirname, 'local-dump.sql');

  if (!fs.existsSync(dbFile)) {
    console.error('❌ فایل testbaan.db در پوشه پروژه یافت نشد!');
    process.exit(1);
  }

  const db = new Database(dbFile);
  db.exec('PRAGMA busy_timeout = 5000;');

  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {}

  console.log('⏳ در حال استخراج ساختار و داده‌های testbaan.db...');

  const tables = db
    .prepare("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .all();

  const preferredOrder = [
    'users',
    'books',
    'otps',
    'answer_sheets',
    'user_permissions',
    'user_submissions',
    'user_sheet_progress',
    'user_tags',
  ];

  const orderedTables = [...tables].sort((a, b) => {
    const idxA = preferredOrder.indexOf(a.name);
    const idxB = preferredOrder.indexOf(b.name);
    if (idxA === -1 && idxB === -1) return 0;
    if (idxA === -1) return 1;
    if (idxB === -1) return -1;
    return idxA - idxB;
  });

  const lines = [];
  lines.push('PRAGMA defer_foreign_keys = TRUE;');
  lines.push('');

  for (const t of [...orderedTables].reverse()) {
    lines.push(`DROP TABLE IF EXISTS "${t.name}";`);
  }
  lines.push('');

  for (const t of orderedTables) {
    lines.push(`${String(t.sql).trim().replace(/;$/, '')};`);

    const rows = db.prepare(`SELECT * FROM "${t.name}"`).all();
    if (rows.length > 0) {
      const columns = Object.keys(rows[0]);
      const colsSql = columns.map((c) => `"${c}"`).join(',');
      for (const row of rows) {
        const vals = columns.map((c) => escapeSqlValue(row[c])).join(',');
        lines.push(`INSERT INTO "${t.name}" (${colsSql}) VALUES (${vals});`);
      }
    }
    lines.push('');
  }

  db.close();
  fs.writeFileSync(outFile, lines.join('\n'), 'utf8');
  console.log('✅ بکاپ کامل با موفقیت در فایل local-dump.sql ذخیره شد!');
}

try {
  exportLocalDb();
} catch (err) {
  console.error('❌ خطا در خروجی گرفتن از دیتابیس:', err);
  process.exit(1);
}