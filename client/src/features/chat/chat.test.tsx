import type { Message, MyRoom } from "@pulse/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { tokenStore } from "../../api/client";
import { FakeSocket } from "../../test/fake-socket";
import { mockApi, renderApp } from "../../test/render";

const ada = { id: "ada", username: "ada", displayName: "Ada" };
const grace = { id: "grace", username: "grace", displayName: "Grace Hopper" };

function room(id: string, overrides: Partial<MyRoom> = {}): MyRoom {
  return {
    id,
    slug: id,
    name: id,
    description: "",
    createdBy: "ada",
    createdAt: "2026-01-01T00:00:00.000Z",
    memberCount: 2,
    unreadCount: 0,
    lastMessageAt: null,
    ...overrides,
  };
}

function message(id: string, body: string, author = grace): Message {
  return { id, roomId: "general", author, body, createdAt: new Date().toISOString(), editedAt: null };
}

describe("chat", () => {
  let socket: FakeSocket;

  beforeEach(() => {
    tokenStore.set("tok");
    socket = new FakeSocket();
    socket.onAck("room:watch", (roomId) => ({ roomId, online: [ada, grace] }));
    mockApi({
      "GET /auth/me": () => ({ status: 200, body: { user: ada } }),
      "GET /rooms/mine": () => ({
        status: 200,
        body: { rooms: [room("general", { lastMessageAt: "2026-03-01T00:00:00Z" }), room("random", { unreadCount: 2 })] },
      }),
      "GET /rooms/general/messages": () => ({
        status: 200,
        body: { messages: [message("m1", "Welcome to Pulse!")], nextCursor: null },
      }),
    });
  });

  async function openGeneral() {
    renderApp("/", { socket: socket.asSocket() });
    return screen.findByRole("region", { name: "#general" });
  }

  it("opens the most recent room, watches it, and shows history and presence", async () => {
    const roomEl = await openGeneral();

    expect(await within(roomEl).findByText("Welcome to Pulse!")).toBeInTheDocument();
    expect(socket.emittedEvents("room:watch")[0][0]).toBe("general");
    expect(socket.emittedEvents("room:read")[0][0]).toBe("general");
    expect(await within(roomEl).findByText("2 here")).toBeInTheDocument();
    expect(screen.getByLabelText("2 unread")).toBeInTheDocument();
  });

  it("renders messages that arrive over the socket", async () => {
    const roomEl = await openGeneral();
    await within(roomEl).findByText("Welcome to Pulse!");

    act(() => socket.receive("message:new", message("m2", "Live from the socket")));

    expect(await within(roomEl).findByText("Live from the socket")).toBeInTheDocument();
  });

  it("sends messages through the socket and clears the composer", async () => {
    socket.onAck("message:send", (payload) => {
      const { body } = payload as { body: string };
      const sent = message("m3", body, ada);
      queueMicrotask(() => socket.receive("message:new", sent));
      return sent;
    });
    const roomEl = await openGeneral();

    const input = within(roomEl).getByLabelText("Message #general");
    await userEvent.type(input, "Hello everyone{Enter}");

    expect(await within(roomEl).findByText("Hello everyone")).toBeInTheDocument();
    expect(input).toHaveValue("");
    expect(socket.emittedEvents("message:send")[0][0]).toEqual({ roomId: "general", body: "Hello everyone" });
    expect(socket.emittedEvents("typing:set")[0][0]).toEqual({ roomId: "general", isTyping: true });
  });

  it("shows send errors from the server", async () => {
    socket.onAck("message:send", () => new Error("You're sending messages too quickly"));
    const roomEl = await openGeneral();

    await userEvent.type(within(roomEl).getByLabelText("Message #general"), "spam{Enter}");

    expect(await within(roomEl).findByRole("alert")).toHaveTextContent("too quickly");
  });

  it("shows who is typing", async () => {
    const roomEl = await openGeneral();
    await within(roomEl).findByText("Welcome to Pulse!");

    act(() => socket.receive("typing:update", { roomId: "general", user: grace, isTyping: true }));
    expect(await within(roomEl).findByText("Grace Hopper is typing…")).toBeInTheDocument();

    act(() => socket.receive("typing:update", { roomId: "general", user: grace, isTyping: false }));
    await waitFor(() => expect(within(roomEl).queryByText(/is typing/)).not.toBeInTheDocument());
  });

  it("bumps unread badges for activity in other rooms", async () => {
    await openGeneral();
    await screen.findByLabelText("2 unread");

    act(() => socket.receive("room:activity", { roomId: "random", authorId: "grace", at: "2026-03-05T00:00:00Z" }));
    expect(await screen.findByLabelText("3 unread")).toBeInTheDocument();

    // Activity in the open room doesn't count as unread.
    act(() => socket.receive("room:activity", { roomId: "general", authorId: "grace", at: "2026-03-05T00:00:01Z" }));
    expect(screen.queryAllByLabelText(/unread/)).toHaveLength(1);
  });
});
