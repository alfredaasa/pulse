import type { Message, PresencePayload, Room } from "@pulse/shared";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TokenBucket } from "../src/realtime/rate-limit.js";
import type { TestUser } from "./helpers.js";
import { type ClientSocket, nextEvent, noEvent, startServer } from "./realtime-helpers.js";

type Server = Awaited<ReturnType<typeof startServer>>;
type AckResult<T> = { ok: true; data: T } | { ok: false; error: string };

let server: Server;
let ada: TestUser;
let grace: TestUser;
let general: string;
let adaSocket: ClientSocket;
let graceSocket: ClientSocket;

const watch = (socket: ClientSocket, roomId: string) =>
  new Promise<AckResult<PresencePayload>>((resolve) => socket.emit("room:watch", roomId, resolve));

const send = (socket: ClientSocket, roomId: string, body: string) =>
  new Promise<AckResult<Message>>((resolve) => socket.emit("message:send", { roomId, body }, resolve));

beforeEach(async () => {
  server = await startServer();
  ada = await server.user("Ada");
  grace = await server.user("Grace");
  general = await server.generalRoomId(ada);
  adaSocket = await server.connect(ada.token);
  graceSocket = await server.connect(grace.token);
});

afterEach(async () => {
  await server.close();
});

describe("connection", () => {
  it("rejects sockets without a valid token", async () => {
    await expect(server.connect("not-a-token")).rejects.toThrow("unauthorized");
  });
});

describe("watching rooms", () => {
  it("acknowledges with presence and broadcasts arrivals", async () => {
    const first = await watch(adaSocket, general);
    expect(first).toEqual({ ok: true, data: { roomId: general, online: [ada.user] } });

    const update = nextEvent(adaSocket, "presence:update", (p) => p.online.length === 2);
    await watch(graceSocket, general);
    expect((await update).online.map((u) => u.displayName)).toEqual(["Ada", "Grace"]);
  });

  it("refuses rooms the user has not joined", async () => {
    const created = await request(server.app).post("/api/rooms").set(ada.auth).send({ name: "Secret" });
    const result = await watch(graceSocket, (created.body.room as Room).id);
    expect(result).toEqual({ ok: false, error: "You are not a member of this room" });
  });

  it("keeps a user present until their last tab disconnects", async () => {
    const secondTab = await server.connect(ada.token);
    await watch(adaSocket, general);
    await watch(secondTab, general);
    await watch(graceSocket, general);

    secondTab.disconnect();
    expect(await noEvent(graceSocket, "presence:update")).toBe(true);

    const update = nextEvent(graceSocket, "presence:update");
    adaSocket.disconnect();
    expect((await update).online.map((u) => u.displayName)).toEqual(["Grace"]);
  });
});

describe("messages", () => {
  beforeEach(async () => {
    await watch(adaSocket, general);
    await watch(graceSocket, general);
  });

  it("delivers messages to everyone watching the room", async () => {
    const received = nextEvent(graceSocket, "message:new");
    const result = await send(adaSocket, general, "  Hello, Grace!  ");

    expect(result.ok).toBe(true);
    const message = await received;
    expect(message).toMatchObject({ roomId: general, body: "Hello, Grace!", author: { displayName: "Ada" } });

    const history = await request(server.app).get(`/api/rooms/${general}/messages`).set(grace.auth);
    expect(history.body.messages.map((m: Message) => m.body)).toEqual(["Hello, Grace!"]);
  });

  it("validates message bodies", async () => {
    expect(await send(adaSocket, general, "   ")).toEqual({ ok: false, error: "Message cannot be empty" });
    const tooLong = await send(adaSocket, general, "x".repeat(2001));
    expect(tooLong.ok).toBe(false);
  });

  it("notifies every member with room activity, even when not watching", async () => {
    graceSocket.emit("room:unwatch", general);
    const activity = nextEvent(graceSocket, "room:activity");
    await send(adaSocket, general, "ping");
    expect(await activity).toMatchObject({ roomId: general, authorId: ada.user.id });
  });

  it("lets authors edit and delete their own messages only", async () => {
    const sent = await send(adaSocket, general, "Helo");
    if (!sent.ok) throw new Error(sent.error);
    const id = sent.data.id;

    const updated = nextEvent(graceSocket, "message:updated");
    const edit = await new Promise<AckResult<Message>>((r) =>
      adaSocket.emit("message:edit", { messageId: id, body: "Hello" }, r),
    );
    expect(edit.ok).toBe(true);
    expect(await updated).toMatchObject({ id, body: "Hello", editedAt: expect.any(String) });

    const stolen = await new Promise<AckResult<undefined>>((r) =>
      graceSocket.emit("message:delete", { messageId: id }, r),
    );
    expect(stolen.ok).toBe(false);

    const deleted = nextEvent(graceSocket, "message:deleted");
    await new Promise((r) => adaSocket.emit("message:delete", { messageId: id }, r));
    expect(await deleted).toEqual({ roomId: general, messageId: id });
  });

  it("rate-limits floods", async () => {
    const results = [];
    for (let i = 0; i < 12; i++) results.push(await send(adaSocket, general, `spam ${i}`));
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    expect(results.at(-1)).toEqual({ ok: false, error: "You're sending messages too quickly" });
  });
});

describe("typing indicators", () => {
  it("are relayed to others in the room but not echoed back", async () => {
    await watch(adaSocket, general);
    await watch(graceSocket, general);

    const typing = nextEvent(graceSocket, "typing:update");
    adaSocket.emit("typing:set", { roomId: general, isTyping: true });
    expect(await typing).toMatchObject({ roomId: general, isTyping: true, user: { displayName: "Ada" } });
    expect(await noEvent(adaSocket, "typing:update")).toBe(true);
  });

  it("are cleared when the typist sends a message", async () => {
    await watch(adaSocket, general);
    await watch(graceSocket, general);
    adaSocket.emit("typing:set", { roomId: general, isTyping: true });
    await nextEvent(graceSocket, "typing:update", (p) => p.isTyping);

    const cleared = nextEvent(graceSocket, "typing:update", (p) => !p.isTyping);
    await send(adaSocket, general, "done typing");
    await expect(cleared).resolves.toMatchObject({ isTyping: false });
  });
});

describe("membership changes", () => {
  it("announces joins and stops a leaver from receiving events", async () => {
    const created = await request(server.app).post("/api/rooms").set(ada.auth).send({ name: "Design" });
    const roomId = (created.body.room as Room).id;
    await watch(adaSocket, roomId);

    const joined = nextEvent(adaSocket, "room:member-joined");
    await request(server.app).post(`/api/rooms/${roomId}/join`).set(grace.auth);
    expect(await joined).toMatchObject({ roomId, memberCount: 2, user: { displayName: "Grace" } });

    await watch(graceSocket, roomId);
    await request(server.app).post(`/api/rooms/${roomId}/leave`).set(grace.auth);

    await send(adaSocket, roomId, "after grace left");
    expect(await noEvent(graceSocket, "message:new")).toBe(true);
    expect((await send(graceSocket, roomId, "can I still post?")).ok).toBe(false);
  });
});

describe("TokenBucket", () => {
  it("refills over time", () => {
    let now = 0;
    const bucket = new TokenBucket(2, 1000, () => now);
    expect([bucket.tryTake(), bucket.tryTake(), bucket.tryTake()]).toEqual([true, true, false]);
    now = 500;
    expect(bucket.tryTake()).toBe(true);
    expect(bucket.tryTake()).toBe(false);
  });
});
