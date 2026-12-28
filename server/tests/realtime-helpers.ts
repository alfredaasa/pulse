import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { ClientToServerEvents, MyRoom, ServerToClientEvents } from "@pulse/shared";
import { io as connectClient, type Socket } from "socket.io-client";
import request from "supertest";
import { createApp } from "../src/app.js";
import { openDatabase } from "../src/db/index.js";
import { EventBus } from "../src/realtime/bus.js";
import { attachRealtime } from "../src/realtime/socket.js";
import { registerUser, type TestUser } from "./helpers.js";

export type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** A real HTTP + Socket.io server on a random port, plus helpers to drive it. */
export async function startServer() {
  const db = openDatabase(":memory:");
  const bus = new EventBus();
  const app = createApp(db, bus);
  const httpServer = createServer(app);
  const io = attachRealtime(httpServer, db, bus, { corsOrigin: "*" });
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  const url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
  const sockets: ClientSocket[] = [];

  return {
    db,
    app,
    url,

    async user(name: string) {
      return registerUser(app, name);
    },

    async generalRoomId(user: TestUser) {
      const rooms = (await request(app).get("/api/rooms/mine").set(user.auth)).body.rooms as MyRoom[];
      return rooms.find((r) => r.slug === "general")!.id;
    },

    connect(token: string): Promise<ClientSocket> {
      const socket: ClientSocket = connectClient(url, {
        auth: { token },
        transports: ["websocket"],
        reconnection: false,
        forceNew: true,
      });
      sockets.push(socket);
      return new Promise((resolve, reject) => {
        socket.once("connect", () => resolve(socket));
        socket.once("connect_error", reject);
      });
    },

    async close() {
      for (const socket of sockets) socket.disconnect();
      await new Promise<void>((resolve) => io.close(() => resolve()));
      db.close();
    },
  };
}

/** Resolves with the next `event` payload that matches `predicate`. */
export function nextEvent<E extends keyof ServerToClientEvents>(
  socket: ClientSocket,
  event: E,
  predicate: (...args: Parameters<ServerToClientEvents[E]>) => boolean = () => true,
  timeoutMs = 2000,
): Promise<Parameters<ServerToClientEvents[E]>[0]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, listener as never);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);
    const listener = (...args: Parameters<ServerToClientEvents[E]>) => {
      if (!predicate(...args)) return;
      clearTimeout(timer);
      socket.off(event, listener as never);
      resolve(args[0]);
    };
    socket.on(event, listener as never);
  });
}

/** Asserts that `event` does NOT arrive within `ms`. */
export async function noEvent(socket: ClientSocket, event: keyof ServerToClientEvents, ms = 200) {
  let received = false;
  const listener = () => {
    received = true;
  };
  socket.on(event, listener);
  await new Promise((resolve) => setTimeout(resolve, ms));
  socket.off(event, listener);
  return !received;
}
