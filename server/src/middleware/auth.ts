import type { Request, RequestHandler } from "express";
import { HttpError } from "../lib/errors.js";
import { verifyAccessToken } from "../lib/tokens.js";

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

/** Extracts the token from an `Authorization: Bearer <token>` header. */
export function bearerToken(header: string | undefined): string | undefined {
  return header?.startsWith("Bearer ") ? header.slice(7) : undefined;
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = bearerToken(req.headers.authorization);
  if (!token) throw HttpError.unauthorized();

  const userId = await verifyAccessToken(token);
  if (!userId) throw HttpError.unauthorized("Invalid or expired token");

  req.userId = userId;
  next();
};

/** The authenticated user's id. Only call after `requireAuth`. */
export function currentUserId(req: Request): string {
  if (!req.userId) throw HttpError.unauthorized();
  return req.userId;
}
