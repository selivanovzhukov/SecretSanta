import fs from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

function buildLibsqlClient() {
  const remoteUrl = process.env.DATABASE_URL?.trim();
  if (remoteUrl) {
    return createClient({
      url: remoteUrl,
      authToken: process.env.DATABASE_AUTH_TOKEN?.trim() || undefined,
    });
  }

  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, "secretsanta.db");
  return createClient({
    url: `file:${dbPath}`,
  });
}

const client = buildLibsqlClient();

export const db = drizzle(client, { schema });

let initialized = false;
let initPromise: Promise<void> | null = null;

/**
 * Ensures SQLite tables exist before any query runs.
 * Idempotent and safe for concurrent requests.
 */
export async function ensureDbInitialized(): Promise<void> {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    await client.executeMultiple(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        budget TEXT NOT NULL DEFAULT '',
        event_date TEXT NOT NULL DEFAULT '',
        location TEXT NOT NULL DEFAULT '',
        allow_self_register INTEGER NOT NULL DEFAULT 1,
        enable_wishlist INTEGER NOT NULL DEFAULT 1,
        enable_chat INTEGER NOT NULL DEFAULT 1,
        show_report_to_participants INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'OPEN',
        admin_token_hash TEXT NOT NULL,
        admin_token_enc TEXT,
        creator_telegram_user_id TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS participants (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        pin_hash TEXT,
        wishlist TEXT NOT NULL DEFAULT '',
        telegram_user_id TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS participants_event_name_idx
        ON participants(event_id, name);

      CREATE TABLE IF NOT EXISTS exclusions (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        santa_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
        recipient_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE
      );
      CREATE UNIQUE INDEX IF NOT EXISTS exclusions_unique_pair_idx
        ON exclusions(event_id, santa_id, recipient_id);

      CREATE TABLE IF NOT EXISTS assignments (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        santa_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
        recipient_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE
      );
      CREATE UNIQUE INDEX IF NOT EXISTS assignments_event_santa_idx
        ON assignments(event_id, santa_id);
      CREATE UNIQUE INDEX IF NOT EXISTS assignments_event_recipient_idx
        ON assignments(event_id, recipient_id);

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
        sender_role TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);

    // Idempotent column migrations for existing databases
    const eventCols = await client.execute(`PRAGMA table_info(events);`);
    const colNames = new Set(eventCols.rows.map((r) => String(r.name)));
    if (!colNames.has("enable_wishlist")) {
      await client.execute(
        `ALTER TABLE events ADD COLUMN enable_wishlist INTEGER NOT NULL DEFAULT 1;`
      );
    }
    if (!colNames.has("enable_chat")) {
      await client.execute(
        `ALTER TABLE events ADD COLUMN enable_chat INTEGER NOT NULL DEFAULT 1;`
      );
    }
    if (!colNames.has("admin_token_enc")) {
      await client.execute(
        `ALTER TABLE events ADD COLUMN admin_token_enc TEXT;`
      );
    }
    if (!colNames.has("creator_telegram_user_id")) {
      await client.execute(
        `ALTER TABLE events ADD COLUMN creator_telegram_user_id TEXT;`
      );
    }
    if (!colNames.has("show_report_to_participants")) {
      await client.execute(
        `ALTER TABLE events ADD COLUMN show_report_to_participants INTEGER NOT NULL DEFAULT 0;`
      );
    }

    initialized = true;
  })();

  return initPromise;
}
