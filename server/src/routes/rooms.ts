import { Router } from "express";
import { z } from "zod";
import type { Db } from "../db/index.js";
import { HttpError } from "../lib/errors.js";
import { currentUserId, requireAuth } from "../middleware/auth.js";
import { decodeCursor, listMessages, PAGE_SIZE_MAX } from "../modules/messages.js";
import {
  createRoom,
  findRoom,
  isMember,
  joinRoom,
  leaveRoom,
  listMyRooms,
  listRooms,
  markRead,
  memberCount,
  SlugTakenError,
} from "../modules/rooms.js";
import { findUserById } from "../modules/users.js";
import type { EventBus } from "../realtime/bus.js";

const createRoomSchema = z.object({
  name: z.string().trim().min(2, "Room name must be at least 2 characters").max(40),
  description: z.string().trim().max(200).optional(),
});

const historyQuery = z.object({
  before: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).optional(),
});

export function createRoomRouter(db: Db, bus: EventBus) {
  const router = Router();
  router.use(requireAuth);

  const roomOr404 = (id: string) => {
    const room = findRoom(db, id);
    if (!room) throw HttpError.notFound("Room not found");
    return room;
  };

  router.get("/", (req, res) => {
    res.json({ rooms: listRooms(db, currentUserId(req)) });
  });

  router.get("/mine", (req, res) => {
    res.json({ rooms: listMyRooms(db, currentUserId(req)) });
  });

  router.post("/", (req, res) => {
    const input = createRoomSchema.parse(req.body);
    try {
      res.status(201).json({ room: createRoom(db, currentUserId(req), input) });
    } catch (error) {
      if (error instanceof SlugTakenError) throw HttpError.conflict(error.message);
      throw error;
    }
  });

  router.post("/:roomId/join", (req, res) => {
    const userId = currentUserId(req);
    const room = roomOr404(req.params.roomId);

    if (joinRoom(db, room.id, userId)) {
      const user = findUserById(db, userId)!;
      bus.emit("member-joined", { roomId: room.id, user, memberCount: memberCount(db, room.id) });
    }
    res.json({ room: findRoom(db, room.id) });
  });

  router.post("/:roomId/leave", (req, res) => {
    const userId = currentUserId(req);
    const room = roomOr404(req.params.roomId);

    if (leaveRoom(db, room.id, userId)) {
      bus.emit("member-left", { roomId: room.id, userId, memberCount: memberCount(db, room.id) });
    }
    res.status(204).end();
  });

  router.get("/:roomId/messages", (req, res) => {
    const userId = currentUserId(req);
    const room = roomOr404(req.params.roomId);
    if (!isMember(db, room.id, userId)) throw HttpError.forbidden("Join this room to read its messages");

    const query = historyQuery.parse(req.query);
    const before = query.before ? decodeCursor(query.before) : undefined;
    if (before === null) throw HttpError.badRequest("Invalid cursor");

    res.json(listMessages(db, room.id, { before, limit: query.limit }));
  });

  router.post("/:roomId/read", (req, res) => {
    const room = roomOr404(req.params.roomId);
    markRead(db, room.id, currentUserId(req));
    res.status(204).end();
  });

  return router;
}
