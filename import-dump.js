const fs = require('fs');
const path = require('path');
const sqlite = require('node:sqlite');

const Database = sqlite.Database ?? sqlite.DatabaseSync;

function importDump() {
  const fileName = process.argv[2] || 'remote-dump.sql';
  const dumpFile = path.join(__dirname, fileName);
  const dbFile = path.join(__dirname, 'testbaan.db');

  if (!fs.existsSync(dumpFile)) {
    console.error(`❌ فایل ${fileName} در پوشه پروژه یافت نشد!`);
    process.exit(1);
  }

  // پاکسازی کامل فایل اصلی و فایل‌های موقت WAL/SHM برای جلوگیری از تداخل
  for (const file of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`]) {
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }

  const db = new Database(dbFile);
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = OFF;');

  console.log(`⏳ در حال ایمپورت ${fileName} به دیتابیس محلی...`);
  const sql = fs.readFileSync(dumpFile, 'utf8');
  db.exec(sql);
  db.exec('PRAGMA foreign_keys = ON;');
  db.close();

  console.log('✅ تمام اطلاعات با موفقیت روی testbaan.db بارگذاری شد!');
}

try {
  importDump();
} catch (err) {
  console.error('❌ خطا در ایمپورت دیتابیس:', err);
  process.exit(1);
}