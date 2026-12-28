import type { Message, MyRoom } from "@pulse/shared";
import { describe, expect, it } from "vitest";
import {
  appendMessage,
  applyRoomActivity,
  buildTimeline,
  flattenHistory,
  type History,
  removeMessage,
  replaceMessage,
} from "./messages";

const ada = { id: "ada", username: "ada", displayName: "Ada" };
const grace = { id: "grace", username: "grace", displayName: "Grace" };

function msg(id: string, createdAt: string, author = ada, body = id): Message {
  return { id, roomId: "r1", author, body, createdAt, editedAt: null };
}

const history: History = {
  pageParams: [undefined, "cursor"],
  pages: [
    { messages: [msg("m3", "2026-03-02T10:00:00Z"), msg("m4", "2026-03-02T10:01:00Z")], nextCursor: "cursor" },
    { messages: [msg("m1", "2026-03-01T09:00:00Z"), msg("m2", "2026-03-01T09:01:00Z")], nextCursor: null },
  ],
};

const ids = (h: History | undefined) => flattenHistory(h).map((m) => m.id);

describe("history helpers", () => {
  it("flattens pages oldest first", () => {
    expect(ids(history)).toEqual(["m1", "m2", "m3", "m4"]);
  });

  it("appends to the newest page and ignores duplicates", () => {
    const next = appendMessage(history, msg("m5", "2026-03-02T10:02:00Z"));
    expect(ids(next)).toEqual(["m1", "m2", "m3", "m4", "m5"]);
    expect(appendMessage(next, msg("m5", "2026-03-02T10:02:00Z"))).toBe(next);
  });

  it("replaces and removes messages on any page", () => {
    const edited = replaceMessage(history, { ...msg("m1", "2026-03-01T09:00:00Z"), body: "edited" });
    expect(flattenHistory(edited)[0].body).toBe("edited");
    expect(ids(removeMessage(history, "m3"))).toEqual(["m1", "m2", "m4"]);
  });

  it("leaves an unloaded cache alone", () => {
    expect(appendMessage(undefined, msg("x", "2026-01-01T00:00:00Z"))).toBeUndefined();
  });
});

describe("buildTimeline", () => {
  const now = new Date("2026-03-02T12:00:00");

  it("adds day separators and groups consecutive messages by author", () => {
    const timeline = buildTimeline(
      [
        msg("a", "2026-03-01T09:00:00", ada),
        msg("b", "2026-03-01T09:02:00", ada),
        msg("c", "2026-03-01T09:03:00", grace),
        msg("d", "2026-03-01T09:30:00", grace), // > 5 minutes later
        msg("e", "2026-03-02T08:00:00", grace), // new day
      ],
      now,
    );

    expect(timeline.map((item) => (item.type === "day" ? item.label : `${item.key}${item.showHeader ? "*" : ""}`))).toEqual([
      "Yesterday",
      "a*",
      "b",
      "c*",
      "d*",
      "Today",
      "e*",
    ]);
  });
});

describe("applyRoomActivity", () => {
  const room = (id: string, unreadCount: number, lastMessageAt: string | null): MyRoom => ({
    id,
    name: id,
    slug: id,
    description: "",
    createdBy: "x",
    createdAt: "2026-01-01T00:00:00Z",
    memberCount: 2,
    unreadCount,
    lastMessageAt,
  });
  const rooms = [room("general", 0, "2026-03-02T10:00:00Z"), room("random", 1, "2026-03-01T10:00:00Z")];

  it("bumps unread counts for background rooms and re-sorts by activity", () => {
    const result = applyRoomActivity(
      rooms,
      { roomId: "random", authorId: "grace", at: "2026-03-03T00:00:00Z" },
      { currentUserId: "ada", activeRoomId: "general" },
    );
    expect(result?.map((r) => [r.id, r.unreadCount])).toEqual([
      ["random", 2],
      ["general", 0],
    ]);
  });

  it("does not count the user's own messages or the open room", () => {
    const own = applyRoomActivity(rooms, { roomId: "random", authorId: "ada", at: "2026-03-03T00:00:00Z" }, {
      currentUserId: "ada",
      activeRoomId: "general",
    });
    const active = applyRoomActivity(rooms, { roomId: "general", authorId: "grace", at: "2026-03-03T00:00:00Z" }, {
      currentUserId: "ada",
      activeRoomId: "general",
    });
    expect(own?.find((r) => r.id === "random")?.unreadCount).toBe(1);
    expect(active?.find((r) => r.id === "general")?.unreadCount).toBe(0);
  });
});
