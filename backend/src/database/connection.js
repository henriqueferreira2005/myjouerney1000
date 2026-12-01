const fs = require('fs');
const path = require('path');

const databaseUrl = process.env.DATABASE_URL;
const dialect = databaseUrl ? 'postgres' : 'sqlite';
let client;
let schemaPromise;

function sqliteDatabase() {
  if (client) return client;
  const Database = require('better-sqlite3');
  const filename = process.env.DB_PATH || path.join(__dirname, '../../data/myjourney.sqlite');
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  client = new Database(filename);
  client.pragma('foreign_keys = ON');
  client.pragma('journal_mode = WAL');
  client.pragma('busy_timeout = 5000');
  return client;
}

function postgresDatabase() {
  if (client) return client;
  const postgres = require('postgres');
  client = postgres(databaseUrl, {
    max: Number(process.env.DB_POOL_SIZE) || 5,
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: process.env.NODE_ENV === 'production' ? 'require' : 'prefer'
  });
  return client;
}

function sqliteStatement(text, params) {
  const ordered = [];
  const sql = text.replace(/\$(\d+)/g, (_match, position) => {
    ordered.push(params[Number(position) - 1]);
    return '?';
  });
  return { sql, params: ordered };
}

async function query(text, params = []) {
  if (dialect === 'postgres') {
    const rows = await postgresDatabase().unsafe(text, params);
    return { rows: Array.from(rows), rowCount: rows.count ?? rows.length };
  }

  const db = sqliteDatabase();
  const statement = sqliteStatement(text, params);
  const prepared = db.prepare(statement.sql);
  if (prepared.reader) {
    const rows = prepared.all(...statement.params);
    return { rows, rowCount: rows.length };
  }
  const result = prepared.run(...statement.params);
  return { rows: [], rowCount: result.changes, lastInsertId: Number(result.lastInsertRowid) };
}

async function initializeSchema() {
  if (dialect === 'postgres') {
    const sql = postgresDatabase();
    await sql.unsafe(`
      CREATE TABLE IF NOT EXISTS users (
        id BIGSERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS user_state (
        user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        data JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS diary_entries (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        mood TEXT NOT NULL,
        intensity INTEGER NOT NULL CHECK (intensity BETWEEN 1 AND 10),
        trigger_text TEXT DEFAULT '', thoughts TEXT DEFAULT '', sensations TEXT DEFAULT '', notes TEXT DEFAULT '',
        entry_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS diary_entries_user_date_idx ON diary_entries(user_id, entry_date DESC);
      CREATE TABLE IF NOT EXISTS reminders (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        time TEXT NOT NULL,
        days_json TEXT NOT NULL,
        types_json TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS reminders_user_idx ON reminders(user_id);
      CREATE TABLE IF NOT EXISTS gad7_results (
        id BIGSERIAL PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 21),
        answers_json TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS gad7_results_user_date_idx ON gad7_results(user_id, created_at DESC);
    `);
    return;
  }

  sqliteDatabase().exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS user_state (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS diary_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mood TEXT NOT NULL,
      intensity INTEGER NOT NULL CHECK (intensity BETWEEN 1 AND 10),
      trigger_text TEXT DEFAULT '', thoughts TEXT DEFAULT '', sensations TEXT DEFAULT '', notes TEXT DEFAULT '',
      entry_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS diary_entries_user_date_idx ON diary_entries(user_id, entry_date DESC);
    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      time TEXT NOT NULL, days_json TEXT NOT NULL, types_json TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS reminders_user_idx ON reminders(user_id);
    CREATE TABLE IF NOT EXISTS gad7_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 21),
      answers_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS gad7_results_user_date_idx ON gad7_results(user_id, created_at DESC);
  `);
}

function ensureSchema() {
  if (!schemaPromise) schemaPromise = initializeSchema();
  return schemaPromise;
}

async function close() {
  if (!client) return;
  if (dialect === 'postgres') await client.end({ timeout: 2 });
  else client.close();
  client = null;
  schemaPromise = null;
}

module.exports = { query, ensureSchema, close, dialect };
