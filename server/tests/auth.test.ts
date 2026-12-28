import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { type App, setupApp } from "./helpers.js";

describe("auth", () => {
  let app: App;
  const ada = { username: "ada_l", displayName: "Ada Lovelace", password: "analytical-engine" };

  beforeEach(() => {
    ({ app } = setupApp());
  });

  it("registers and returns a token", async () => {
    const res = await request(app).post("/api/auth/register").send(ada);

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: expect.any(String), username: "ada_l", displayName: "Ada Lovelace" });
    expect(res.body.token).toEqual(expect.any(String));
  });

  it("rejects taken usernames regardless of case", async () => {
    await request(app).post("/api/auth/register").send(ada);
    const res = await request(app).post("/api/auth/register").send({ ...ada, username: "ADA_L" });
    expect(res.status).toBe(409);
  });

  it("validates usernames", async () => {
    const res = await request(app).post("/api/auth/register").send({ ...ada, username: "no spaces!" });
    expect(res.status).toBe(400);
    expect(res.body.details[0].path).toBe("username");
  });

  it("logs in and fetches the current user", async () => {
    await request(app).post("/api/auth/register").send(ada);

    const login = await request(app).post("/api/auth/login").send({ username: "Ada_L", password: ada.password });
    expect(login.status).toBe(200);

    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${login.body.token}`);
    expect(me.body.user.username).toBe("ada_l");
  });

  it("rejects bad credentials and missing tokens", async () => {
    await request(app).post("/api/auth/register").send(ada);

    const wrong = await request(app).post("/api/auth/login").send({ username: "ada_l", password: "nope-nope" });
    expect(wrong.status).toBe(401);
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set("Authorization", "Bearer bad")).status).toBe(401);
  });
});
