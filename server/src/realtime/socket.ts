import type { Server as HttpServer } from "node:http";
import type { Ack, ClientToServerEvents, PublicUser, ServerToClientEvents } from "@pulse/shared";
import { Server, type Socket } from "socket.io";
import { all, type Db } from "../db/index.js";
import { verifyAccessToken } from "../lib/tokens.js";
import {
  createMessage,
  deleteMessage,
  editMessage,
  findMessage,
  MESSAGE_MAX_LENGTH,
} from "../modules/messages.js";
import { isMember, markRead } from "../modules/rooms.js";
import { findUserById } from "../modules/users.js";
import type { EventBus } from "./bus.js";
import { PresenceTracker } from "./presence.js";
import { TokenBucket } from "./rate-limit.js";

interface SocketData {
  user: PublicUser;
  watching: Set<string>;
  limiter: TokenBucket;
}

type IoServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type IoSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const roomChannel = (roomId: string) => `room:${roomId}`;
const userChannel = (userId: string) => `user:${userId}`;

class SocketError extends Error {}

/** Runs a handler and reports success or failure through the client's ack callback. */
function withAck<T>(ack: Ack<T> | undefined, handler: () => T) {
  try {
    const data = handler();
    ack?.({ ok: true, data });
  } catch (error) {
    const message = error instanceof SocketError ? error.message : "Something went wrong";
    if (!(error instanceof SocketError)) console.error(error);
    ack?.({ ok: false, error: message });
  }
}

function cleanBody(body: unknown): string {
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) throw new SocketError("Message cannot be empty");
  if (text.length > MESSAGE_MAX_LENGTH) {
    throw new SocketError(`Messages are limited to ${MESSAGE_MAX_LENGTH} characters`);
  }
  return text;
}

export function attachRealtime(
  httpServer: HttpServer,
  db: Db,
  bus: EventBus,
  options: { corsOrigin: string },
): IoServer {
  const io: IoServer = new Server(httpServer, {
    cors: { origin: options.corsOrigin },
    maxHttpBufferSize: 16 * 1024,
  });
  const presence = new PresenceTracker();

  const broadcastPresence = (roomId: string) =>
    io.to(roomChannel(roomId)).emit("presence:update", { roomId, online: presence.online(roomId) });

  // Authenticate the handshake with the same JWT the REST API uses.
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    const userId = typeof token === "string" ? await verifyAccessToken(token) : null;
    const user = userId ? findUserById(db, userId) : undefined;
    if (!user) return next(new Error("unauthorized"));

    socket.data.user = user;
    socket.data.watching = new Set();
    socket.data.limiter = new TokenBucket(10, 10_000);
    next();
  });

  io.on("connection", (socket: IoSocket) => {
    const { user } = socket.data;
    void socket.join(userChannel(user.id));

    const requireMember = (roomId: unknown): string => {
      if (typeof roomId !== "string" || !isMember(db, roomId, user.id)) {
        throw new SocketError("You are not a member of this room");
      }
      return roomId;
    };

    const stopWatching = (roomId: string) => {
      if (!socket.data.watching.delete(roomId)) return;
      void socket.leave(roomChannel(roomId));
      socket.to(roomChannel(roomId)).emit("typing:update", { roomId, user, isTyping: false });
      if (presence.remove(roomId, user.id, socket.id)) broadcastPresence(roomId);
    };

    socket.on("room:watch", (roomId, ack) =>
      withAck(ack, () => {
        const id = requireMember(roomId);
        socket.data.watching.add(id);
        void socket.join(roomChannel(id));
        if (presence.add(id, user, socket.id)) broadcastPresence(id);
        return { roomId: id, online: presence.online(id) };
      }),
    );

    socket.on("room:unwatch", (roomId) => {
      if (typeof roomId === "string") stopWatching(roomId);
    });

    socket.on("message:send", (payload, ack) =>
      withAck(ack, () => {
        const roomId = requireMember(payload?.roomId);
        const body = cleanBody(payload?.body);
        if (!socket.data.limiter.tryTake()) throw new SocketError("You're sending messages too quickly");

        const message = createMessage(db, roomId, user.id, body);
        markRead(db, roomId, user.id, message.createdAt);

        io.to(roomChannel(roomId)).emit("message:new", message);
        socket.to(roomChannel(roomId)).emit("typing:update", { roomId, user, isTyping: false });

        const members = all<{ userId: string }>(db, "SELECT user_id AS userId FROM room_members WHERE room_id = ?", roomId);
        for (const member of members) {
          io.to(userChannel(member.userId)).emit("room:activity", {
            roomId,
            authorId: user.id,
            at: message.createdAt,
          });
        }
        return message;
      }),
    );

    socket.on("message:edit", (payload, ack) =>
      withAck(ack, () => {
        const body = cleanBody(payload?.body);
        const existing = typeof payload?.messageId === "string" ? findMessage(db, payload.messageId) : undefined;
        if (!existing || existing.author.id !== user.id) throw new SocketError("You can only edit your own messages");

        const message = editMessage(db, existing.id, user.id, body)!;
        io.to(roomChannel(message.roomId)).emit("message:updated", message);
        return message;
      }),
    );

    socket.on("message:delete", (payload, ack) =>
      withAck(ack, () => {
        const roomId = typeof payload?.messageId === "string" ? deleteMessage(db, payload.messageId, user.id) : undefined;
        if (!roomId) throw new SocketError("You can only delete your own messages");
        io.to(roomChannel(roomId)).emit("message:deleted", { roomId, messageId: payload.messageId });
        return undefined;
      }),
    );

    socket.on("typing:set", (payload) => {
      const roomId = payload?.roomId;
      if (typeof roomId !== "string" || !socket.data.watching.has(roomId)) return;
      socket.to(roomChannel(roomId)).emit("typing:update", { roomId, user, isTyping: Boolean(payload.isTyping) });
    });

    socket.on("room:read", (roomId) => {
      if (typeof roomId === "string" && isMember(db, roomId, user.id)) markRead(db, roomId, user.id);
    });

    socket.on("disconnect", () => {
      for (const roomId of [...socket.data.watching]) stopWatching(roomId);
    });
  });

  bus.on("member-joined", (event) => {
    io.to(roomChannel(event.roomId)).emit("room:member-joined", event);
  });

  bus.on("member-left", (event) => {
    io.to(roomChannel(event.roomId)).emit("room:member-left", event);
    // A user who left must stop receiving the room's events on every device.
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data.user?.id === event.userId) {
        socket.data.watching.delete(event.roomId);
        void socket.leave(roomChannel(event.roomId));
      }
    }
    if (presence.evict(event.roomId, event.userId)) broadcastPresence(event.roomId);
  });

  return io;
}
