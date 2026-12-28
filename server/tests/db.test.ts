import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { all, get, migrate, openDatabase } from "../src/db/index.js";
import { migrations } from "../src/db/migrations.js";

describe("database", () => {
  it("applies migrations exactly once", () => {
    const db = openDatabase(":memory:");
    migrate(db);
    expect(all<{ id: number }>(db, "SELECT id FROM schema_migrations").map((r) => r.id)).toEqual(
      migrations.map((m) => m.id),
    );
  });

  it("cascades room deletion to members and messages", () => {
    const db = openDatabase(":memory:");
    db.exec(`
      INSERT INTO users (id, username, display_name, password_hash) VALUES ('u1', 'ada', 'Ada', 'x');
      INSERT INTO rooms (id, slug, name, created_by) VALUES ('r1', 'general', 'General', 'u1');
      INSERT INTO room_members (room_id, user_id) VALUES ('r1', 'u1');
      INSERT INTO messages (id, room_id, author_id, body) VALUES ('m1', 'r1', 'u1', 'hi');
    `);

    db.prepare("DELETE FROM rooms WHERE id = 'r1'").run();

    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM room_members")?.n).toBe(0);
    expect(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM messages")?.n).toBe(0);
  });

  it("returns plain objects", () => {
    const db = openDatabase(":memory:");
    const row = get(db, "SELECT 1 AS one");
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
  });
});

describe("GET /api/health", () => {
  it("responds ok, and unknown routes return JSON 404s", async () => {
    const app = createApp(openDatabase(":memory:"));
    expect((await request(app).get("/api/health")).body).toEqual({ status: "ok" });

    const missing = await request(app).get("/api/nope");
    expect(missing.status).toBe(404);
    expect(missing.body.error).toMatch(/not found/i);
  });
});
