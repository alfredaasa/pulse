import type { AuthResponse, PublicUser } from "@pulse/shared";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { config } from "../config.js";
import type { Db } from "../db/index.js";
import { HttpError } from "../lib/errors.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { signAccessToken } from "../lib/tokens.js";
import { currentUserId, requireAuth } from "../middleware/auth.js";
import { joinDefaultRoom } from "../modules/rooms.js";
import { createUser, findUserById, findUserByUsername, toPublic } from "../modules/users.js";

const username = z
  .string()
  .trim()
  .min(3, "Username must be at least 3 characters")
  .max(24, "Username must be at most 24 characters")
  .regex(/^[a-zA-Z0-9_]+$/, "Username can only contain letters, numbers, and underscores");

const registerSchema = z.object({
  username,
  displayName: z.string().trim().min(1, "Display name is required").max(40),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

export function createAuthRouter(db: Db) {
  const router = Router();

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: () => config.NODE_ENV === "test",
    message: { error: "Too many attempts, please try again later" },
  });

  router.post("/register", limiter, async (req, res) => {
    const input = registerSchema.parse(req.body);
    if (findUserByUsername(db, input.username)) {
      throw HttpError.conflict("That username is taken");
    }

    const user = createUser(db, {
      username: input.username,
      displayName: input.displayName,
      passwordHash: await hashPassword(input.password),
    });
    joinDefaultRoom(db, user.id);

    const body: AuthResponse = { user, token: await signAccessToken(user.id) };
    res.status(201).json(body);
  });

  router.post("/login", limiter, async (req, res) => {
    const input = loginSchema.parse(req.body);
    const row = findUserByUsername(db, input.username);
    if (!row || !(await verifyPassword(input.password, row.passwordHash))) {
      throw HttpError.unauthorized("Invalid username or password");
    }

    const body: AuthResponse = { user: toPublic(row), token: await signAccessToken(row.id) };
    res.json(body);
  });

  router.get("/me", requireAuth, (req, res) => {
    const user = findUserById(db, currentUserId(req));
    if (!user) throw HttpError.unauthorized("Account no longer exists");
    res.json({ user } satisfies { user: PublicUser });
  });

  return router;
}
