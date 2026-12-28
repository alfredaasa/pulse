import { randomUUID } from "node:crypto";
import type { Message, MessagePage } from "@pulse/shared";
import { all, type Db, get, run } from "../db/index.js";

export const MESSAGE_MAX_LENGTH = 2000;
export const PAGE_SIZE_MAX = 100;

interface MessageRow {
  id: string;
  roomId: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
}

const columns = `
  msg.id, msg.room_id AS roomId, msg.body, msg.created_at AS createdAt, msg.edited_at AS editedAt,
  u.id AS authorId, u.username AS authorUsername, u.display_name AS authorDisplayName`;

function toMessage(row: MessageRow): Message {
  return {
    id: row.id,
    roomId: row.roomId,
    body: row.body,
    createdAt: row.createdAt,
    editedAt: row.editedAt,
    author: { id: row.authorId, username: row.authorUsername, displayName: row.authorDisplayName },
  };
}

// Timestamps must be strictly increasing so history pages never interleave or
// skip messages written in the same millisecond.
let lastTimestamp = 0;
function nextTimestamp(): string {
  lastTimestamp = Math.max(Date.now(), lastTimestamp + 1);
  return new Date(lastTimestamp).toISOString();
}

// Cursors are opaque to clients: base64url("<createdAt>|<id>").
export function encodeCursor(message: { createdAt: string; id: string }): string {
  return Buffer.from(`${message.createdAt}|${message.id}`).toString("base64url");
}

export function decodeCursor(cursor: string): { createdAt: string; id: string } | null {
  const [createdAt, id] = Buffer.from(cursor, "base64url").toString().split("|");
  if (!createdAt || !id || Number.isNaN(Date.parse(createdAt))) return null;
  return { createdAt, id };
}

export function findMessage(db: Db, id: string): Message | undefined {
  const row = get<MessageRow>(
    db,
    `SELECT ${columns} FROM messages msg JOIN users u ON u.id = msg.author_id WHERE msg.id = ?`,
    id,
  );
  return row && toMessage(row);
}

export function createMessage(db: Db, roomId: string, authorId: string, body: string): Message {
  const id = randomUUID();
  db.prepare("INSERT INTO messages (id, room_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)").run(
    id,
    roomId,
    authorId,
    body,
    nextTimestamp(),
  );
  return findMessage(db, id)!;
}

/**
 * A page of history, newest messages first in the query but returned in
 * chronological order for display. `before` is a cursor from a previous page.
 */
export function listMessages(
  db: Db,
  roomId: string,
  { before, limit = 50 }: { before?: { createdAt: string; id: string }; limit?: number } = {},
): MessagePage {
  const size = Math.min(Math.max(1, limit), PAGE_SIZE_MAX);
  const rows = before
    ? all<MessageRow>(
        db,
        `SELECT ${columns} FROM messages msg JOIN users u ON u.id = msg.author_id
         WHERE msg.room_id = ? AND (msg.created_at, msg.id) < (?, ?)
         ORDER BY msg.created_at DESC, msg.id DESC LIMIT ?`,
        roomId,
        before.createdAt,
        before.id,
        size + 1,
      )
    : all<MessageRow>(
        db,
        `SELECT ${columns} FROM messages msg JOIN users u ON u.id = msg.author_id
         WHERE msg.room_id = ?
         ORDER BY msg.created_at DESC, msg.id DESC LIMIT ?`,
        roomId,
        size + 1,
      );

  // Fetching one extra row tells us whether older history exists.
  const hasMore = rows.length > size;
  const page = rows.slice(0, size);
  const oldest = page.at(-1);

  return {
    messages: page.reverse().map(toMessage),
    nextCursor: hasMore && oldest ? encodeCursor(oldest) : null,
  };
}

/** Edits a message's body. Only its author may do so. */
export function editMessage(db: Db, id: string, userId: string, body: string): Message | undefined {
  const changed = run(
    db,
    "UPDATE messages SET body = ?, edited_at = ? WHERE id = ? AND author_id = ?",
    body,
    new Date().toISOString(),
    id,
    userId,
  );
  return changed ? findMessage(db, id) : undefined;
}

/** Deletes a message. Only its author may do so. Returns the room it was in. */
export function deleteMessage(db: Db, id: string, userId: string): string | undefined {
  const message = findMessage(db, id);
  if (!message || message.author.id !== userId) return undefined;
  run(db, "DELETE FROM messages WHERE id = ?", id);
  return message.roomId;
}
