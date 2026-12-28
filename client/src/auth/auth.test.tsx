import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { tokenStore } from "../api/client";
import { mockApi, renderApp } from "../test/render";

const user = { id: "u1", username: "ada", displayName: "Ada" };

describe("auth", () => {
  it("sends anonymous visitors to the login page", async () => {
    mockApi({});
    const { router } = renderApp("/");
    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/login");
  });

  it("registers and stores the session", async () => {
    const calls = mockApi({
      "POST /auth/register": () => ({ status: 201, body: { user, token: "tok" } }),
    });
    const { router } = renderApp("/register");

    await userEvent.type(screen.getByLabelText("Display name"), "Ada");
    await userEvent.type(screen.getByLabelText("Username"), "ada");
    await userEvent.type(screen.getByLabelText("Password"), "long-password");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(tokenStore.get()).toBe("tok");
    expect(calls[0].body).toEqual({ username: "ada", password: "long-password", displayName: "Ada" });
  });

  it("shows server errors", async () => {
    mockApi({ "POST /auth/login": () => ({ status: 401, body: { error: "Invalid username or password" } }) });
    renderApp("/login");

    await userEvent.type(screen.getByLabelText("Username"), "ada");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid username or password");
  });

  it("drops a rejected stored token", async () => {
    tokenStore.set("stale");
    mockApi({ "GET /auth/me": () => ({ status: 401, body: { error: "Invalid or expired token" } }) });
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(tokenStore.get()).toBeNull();
  });
});
