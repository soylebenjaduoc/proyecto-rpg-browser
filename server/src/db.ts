import { DatabaseSync } from 'node:sqlite';
import * as path from 'node:path';
import * as fs from 'node:fs';

export interface StoredPlayer {
  token: string;
  name: string;
  color: number;
  zone: string;
  x: number;
  y: number;
  z: number;
  createdAt: number;
  updatedAt: number;
}

const PALETTE: Record<string, number> = {
  coral: 0xff6b6b,
  celeste: 0x48d1cc,
  lima: 0x5fba7d,
  ámbar: 0xffd93d,
  violeta: 0xa855f7,
  turquesa: 0x45b7d1,
  naranja: 0xff8c42,
  rosa: 0xfdb9af,
  marrón: 0x8d6e63,
  gris: 0x636e72,
  oro: 0xf1c40f,
  índigo: 0x6c5ce7
};

export function pickPlayerColor(token: string): number {
  let hash = 0;
  for (let i = 0; i < token.length; i++) {
    hash = token.charCodeAt(i) + (hash << 6) + (hash << 16) - hash;
  }
  const idx = ((hash % Object.keys(PALETTE).length) + Object.keys(PALETTE).length) % Object.keys(PALETTE).length;
  const name = Object.keys(PALETTE)[idx];
  return PALETTE[name];
}

function ensureDb(dbPath: string): DatabaseSync {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS players (
      token TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      color INTEGER NOT NULL,
      zone TEXT NOT NULL,
      x REAL NOT NULL,
      y REAL NOT NULL,
      z REAL NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);
  return db;
}

export function createPlayerStore(dbPath: string) {
  const db = ensureDb(dbPath);

  const getPlayerStmt = db.prepare(`SELECT * FROM players WHERE token = ?`);

  function upsertPlayer(record: StoredPlayer): void {
    const stmt = db.prepare(`
      INSERT INTO players (token, name, color, zone, x, y, z, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(token) DO UPDATE SET
        name = excluded.name,
        color = excluded.color,
        zone = excluded.zone,
        x = excluded.x,
        y = excluded.y,
        z = excluded.z,
        updated_at = excluded.updated_at
    `);
    stmt.run(
      record.token,
      record.name,
      record.color,
      record.zone,
      record.x,
      record.y,
      record.z,
      record.createdAt,
      record.updatedAt
    );
  }

  function getPlayerByToken(token: string): StoredPlayer | null {
    const row = getPlayerStmt.get(token);
    if (!row) return null;
    const zone: string = row.zone === 'RefugeScene' ? 'RefugeScene' : 'WorldScene';
    return {
      token: String(row.token),
      name: String(row.name),
      color: Number(row.color),
      zone,
      x: Number(row.x),
      y: Number(row.y),
      z: Number(row.z),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at)
    };
  }

  function closeStore(): void {
    // Handled by caller - just expose for completeness
  }

  return { getPlayerByToken, upsertPlayer, closeStore };
}