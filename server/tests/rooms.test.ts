import type { MessagePage, MyRoom, Room } from "@pulse/shared";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createMessage, decodeCursor, encodeCursor } from "../src/modules/messages.js";
import { slugify } from "../src/modules/rooms.js";
import { EventBus } from "../src/realtime/bus.js";
import { createApp } from "../src/app.js";
import { openDatabase } from "../src/db/index.js";
import { type App, type Db, registerUser, type TestUser } from "./helpers.js";

let db: Db;
let bus: EventBus;
let app: App;
let ada: TestUser;

async function myRooms(user: TestUser) {
  return (await request(app).get("/api/rooms/mine").set(user.auth)).body.rooms as MyRoom[];
}

async function createRoom(user: TestUser, name: string) {
  const res = await request(app).post("/api/rooms").set(user.auth).send({ name });
  expect(res.status).toBe(201);
  return res.body.room as Room;
}

beforeEach(async () => {
  db = openDatabase(":memory:");
  bus = new EventBus();
  app = createApp(db, bus);
  ada = await registerUser(app, "Ada");
});

describe("rooms", () => {
  it("puts new users in #general", async () => {
    const grace = await registerUser(app, "Grace");
    const [general] = await myRooms(grace);
    expect(general).toMatchObject({ slug: "general", memberCount: 2, unreadCount: 0 });
  });

  it("creates a room with the creator as a member", async () => {
    const room = await createRoom(ada, "Product Launch!");
    expect(room).toMatchObject({ name: "Product Launch!", slug: "product-launch", memberCount: 1 });
    expect((await myRooms(ada)).map((r) => r.slug)).toContain("product-launch");
  });

  it("rejects rooms whose slug is taken", async () => {
    await createRoom(ada, "Design");
    const res = await request(app).post("/api/rooms").set(ada.auth).send({ name: "design!!" });
    expect(res.status).toBe(409);
  });

  it("lists all rooms with membership flags", async () => {
    const grace = await registerUser(app, "Grace");
    await createRoom(ada, "Random");

    const res = await request(app).get("/api/rooms").set(grace.auth);
    const bySlug = Object.fromEntries((res.body.rooms as (Room & { isMember: boolean })[]).map((r) => [r.slug, r.isMember]));
    expect(bySlug).toEqual({ general: true, random: false });
  });

  it("joins and leaves rooms, announcing changes on the bus", async () => {
    const room = await createRoom(ada, "Random");
    const grace = await registerUser(app, "Grace");
    const events: string[] = [];
    bus.on("member-joined", (e) => events.push(`joined:${e.user.displayName}:${e.memberCount}`));
    bus.on("member-left", (e) => events.push(`left:${e.memberCount}`));

    await request(app).post(`/api/rooms/${room.id}/join`).set(grace.auth);
    await request(app).post(`/api/rooms/${room.id}/join`).set(grace.auth); // no-op
    await request(app).post(`/api/rooms/${room.id}/leave`).set(grace.auth);

    expect(events).toEqual(["joined:Grace:2", "left:1"]);
  });

  it("counts unread messages from others until the room is read", async () => {
    const grace = await registerUser(app, "Grace");
    const general = (await myRooms(ada))[0];

    createMessage(db, general.id, grace.user.id, "hi");
    createMessage(db, general.id, grace.user.id, "anyone here?");
    createMessage(db, general.id, ada.user.id, "my own message");

    expect((await myRooms(ada))[0].unreadCount).toBe(2);

    await request(app).post(`/api/rooms/${general.id}/read`).set(ada.auth);
    expect((await myRooms(ada))[0].unreadCount).toBe(0);
  });
});

describe("message history", () => {
  let roomId: string;

  beforeEach(async () => {
    roomId = (await myRooms(ada))[0].id;
    for (let i = 1; i <= 7; i++) createMessage(db, roomId, ada.user.id, `m${i}`);
  });

  const page = async (query: string) =>
    (await request(app).get(`/api/rooms/${roomId}/messages${query}`).set(ada.auth)).body as MessagePage;

  it("pages backwards in chronological order without gaps or overlap", async () => {
    const first = await page("?limit=3");
    expect(first.messages.map((m) => m.body)).toEqual(["m5", "m6", "m7"]);

    const second = await page(`?limit=3&before=${first.nextCursor}`);
    expect(second.messages.map((m) => m.body)).toEqual(["m2", "m3", "m4"]);

    const third = await page(`?limit=3&before=${second.nextCursor}`);
    expect(third.messages.map((m) => m.body)).toEqual(["m1"]);
    expect(third.nextCursor).toBeNull();
  });

  it("includes author details", async () => {
    const { messages } = await page("?limit=1");
    expect(messages[0].author).toEqual({ id: ada.user.id, username: ada.user.username, displayName: "Ada" });
  });

  it("is only readable by members", async () => {
    const room = await createRoom(ada, "Private-ish");
    const grace = await registerUser(app, "Grace");
    const res = await request(app).get(`/api/rooms/${room.id}/messages`).set(grace.auth);
    expect(res.status).toBe(403);
  });

  it("rejects malformed cursors", async () => {
    const res = await request(app).get(`/api/rooms/${roomId}/messages?before=garbage`).set(ada.auth);
    expect(res.status).toBe(400);
  });
});

describe("helpers", () => {
  it("slugifies names", () => {
    expect(slugify("  Hello, World!  ")).toBe("hello-world");
    expect(slugify("Café Talk")).toBe("cafe-talk");
    expect(slugify("🚀🚀")).toBe("");
  });

  it("round-trips cursors", () => {
    const cursor = encodeCursor({ createdAt: "2026-01-01T00:00:00.000Z", id: "abc" });
    expect(decodeCursor(cursor)).toEqual({ createdAt: "2026-01-01T00:00:00.000Z", id: "abc" });
    expect(decodeCursor("nope")).toBeNull();
  });
});
