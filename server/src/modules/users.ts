import { randomUUID } from "node:crypto";
import type { PublicUser } from "@pulse/shared";
import { type Db, get } from "../db/index.js";

interface UserRow extends PublicUser {
  passwordHash: string;
}

const columns = "id, username, display_name AS displayName, password_hash AS passwordHash";

export function findUserByUsername(db: Db, username: string): UserRow | undefined {
  return get<UserRow>(db, `SELECT ${columns} FROM users WHERE username = ?`, username);
}

export function findUserById(db: Db, id: string): PublicUser | undefined {
  const row = get<UserRow>(db, `SELECT ${columns} FROM users WHERE id = ?`, id);
  return row && toPublic(row);
}

export function createUser(
  db: Db,
  input: { username: string; displayName: string; passwordHash: string },
): PublicUser {
  const id = randomUUID();
  db.prepare("INSERT INTO users (id, username, display_name, password_hash) VALUES (?, ?, ?, ?)").run(
    id,
    input.username,
    input.displayName,
    input.passwordHash,
  );
  return findUserById(db, id)!;
}

export function toPublic({ passwordHash: _passwordHash, ...user }: UserRow): PublicUser {
  return user;
}
