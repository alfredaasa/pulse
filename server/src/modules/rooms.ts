import { randomUUID } from "node:crypto";
import type { MyRoom, Room } from "@pulse/shared";
import { all, type Db, get, run } from "../db/index.js";

export const DEFAULT_ROOM = { slug: "general", name: "General", description: "Say hello to everyone." };

const roomColumns = `
  r.id, r.slug, r.name, r.description, r.created_by AS createdBy, r.created_at AS createdAt,
  (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id) AS memberCount`;

export class SlugTakenError extends Error {
  constructor() {
    super("A room with a similar name already exists");
  }
}

/** "Product Launch 🚀" → "product-launch". */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function findRoom(db: Db, id: string): Room | undefined {
  return get<Room>(db, `SELECT ${roomColumns} FROM rooms r WHERE r.id = ?`, id);
}

export function isMember(db: Db, roomId: string, userId: string): boolean {
  return Boolean(get(db, "SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ?", roomId, userId));
}

export function memberCount(db: Db, roomId: string): number {
  return get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM room_members WHERE room_id = ?", roomId)!.n;
}

/** Every room, flagged with whether the user has joined it. */
export function listRooms(db: Db, userId: string): (Room & { isMember: boolean })[] {
  return all<Room & { isMember: number }>(
    db,
    `SELECT ${roomColumns},
       EXISTS (SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.user_id = ?) AS isMember
     FROM rooms r
     ORDER BY memberCount DESC, r.name COLLATE NOCASE`,
    userId,
  ).map((room) => ({ ...room, isMember: Boolean(room.isMember) }));
}

/** Rooms the user belongs to, most recently active first, with unread counts. */
export function listMyRooms(db: Db, userId: string): MyRoom[] {
  return all<MyRoom>(
    db,
    `SELECT ${roomColumns},
       (SELECT COUNT(*) FROM messages msg
         WHERE msg.room_id = r.id AND msg.created_at > me.last_read_at AND msg.author_id != me.user_id
       ) AS unreadCount,
       (SELECT MAX(msg.created_at) FROM messages msg WHERE msg.room_id = r.id) AS lastMessageAt
     FROM rooms r
     JOIN room_members me ON me.room_id = r.id AND me.user_id = ?
     ORDER BY COALESCE(lastMessageAt, r.created_at) DESC`,
    userId,
  );
}

export function createRoom(
  db: Db,
  userId: string,
  input: { name: string; description?: string },
): Room {
  const slug = slugify(input.name) || `room-${randomUUID().slice(0, 8)}`;
  if (get(db, "SELECT 1 FROM rooms WHERE slug = ?", slug)) throw new SlugTakenError();

  const id = randomUUID();
  db.prepare("INSERT INTO rooms (id, slug, name, description, created_by) VALUES (?, ?, ?, ?, ?)").run(
    id,
    slug,
    input.name,
    input.description ?? "",
    userId,
  );
  joinRoom(db, id, userId);
  return findRoom(db, id)!;
}

/** Adds the user to the room. Returns false if they were already a member. */
export function joinRoom(db: Db, roomId: string, userId: string): boolean {
  return run(db, "INSERT OR IGNORE INTO room_members (room_id, user_id) VALUES (?, ?)", roomId, userId) > 0;
}

export function leaveRoom(db: Db, roomId: string, userId: string): boolean {
  return run(db, "DELETE FROM room_members WHERE room_id = ? AND user_id = ?", roomId, userId) > 0;
}

export function markRead(db: Db, roomId: string, userId: string, at = new Date().toISOString()): void {
  run(
    db,
    "UPDATE room_members SET last_read_at = MAX(last_read_at, ?) WHERE room_id = ? AND user_id = ?",
    at,
    roomId,
    userId,
  );
}

/** Puts a new user in the default room, creating it the first time. */
export function joinDefaultRoom(db: Db, userId: string): void {
  let room = get<{ id: string }>(db, "SELECT id FROM rooms WHERE slug = ?", DEFAULT_ROOM.slug);
  if (!room) {
    room = createRoom(db, userId, DEFAULT_ROOM);
  }
  joinRoom(db, room.id, userId);
}
