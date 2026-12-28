export interface Migration {
  id: number;
  name: string;
  sql: string;
}

const now = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))";

/** Ordered schema migrations. Never edit one that has shipped — append a new one. */
export const migrations: Migration[] = [
  {
    id: 1,
    name: "initial_schema",
    sql: `
      CREATE TABLE users (
        id            TEXT PRIMARY KEY,
        username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name  TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at    TEXT NOT NULL DEFAULT ${now}
      );

      CREATE TABLE rooms (
        id          TEXT PRIMARY KEY,
        slug        TEXT NOT NULL UNIQUE,
        name        TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        created_by  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at  TEXT NOT NULL DEFAULT ${now}
      );

      -- Membership doubles as the read position used for unread counts.
      CREATE TABLE room_members (
        room_id      TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        joined_at    TEXT NOT NULL DEFAULT ${now},
        last_read_at TEXT NOT NULL DEFAULT ${now},
        PRIMARY KEY (room_id, user_id)
      );
      CREATE INDEX idx_room_members_user ON room_members(user_id);

      CREATE TABLE messages (
        id         TEXT PRIMARY KEY,
        room_id    TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        author_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body       TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT ${now},
        edited_at  TEXT
      );
      -- Supports newest-first history pages and "messages since last read" counts.
      CREATE INDEX idx_messages_room_created ON messages(room_id, created_at, id);
    `,
  },
];
