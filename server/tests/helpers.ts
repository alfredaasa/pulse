import type { AuthResponse } from "@pulse/shared";
import request from "supertest";
import { createApp } from "../src/app.js";
import { type Db, openDatabase } from "../src/db/index.js";

export type App = ReturnType<typeof createApp>;

export function setupApp() {
  const db = openDatabase(":memory:");
  return { db, app: createApp(db) };
}

let counter = 0;

/** Registers a fresh user and returns their token plus an auth header. */
export async function registerUser(app: App, displayName = "Test User") {
  counter += 1;
  const res = await request(app)
    .post("/api/auth/register")
    .send({ username: `user_${counter}`, displayName, password: "correct-horse-battery" });

  if (res.status !== 201) throw new Error(`Registration failed: ${JSON.stringify(res.body)}`);
  const body = res.body as AuthResponse;
  return { ...body, auth: { Authorization: `Bearer ${body.token}` } };
}

export type TestUser = Awaited<ReturnType<typeof registerUser>>;
export type { Db };
