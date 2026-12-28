import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { AuthProvider } from "../auth/AuthContext";
import type { ChatSocket } from "../realtime/SocketProvider";
import { createRoutes } from "../routes";

export function renderApp(path = "/", options: { socket?: ChatSocket } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const socket = options.socket;
  const router = createMemoryRouter(createRoutes(socket ? () => socket : undefined), {
    initialEntries: [path],
  });

  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { router, queryClient };
}

type Handler = (body: unknown) => { status: number; body?: unknown };

/** Stubs `fetch` with a route table keyed by "METHOD /path" (query strings ignored). */
export function mockApi(table: Record<string, Handler>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const path = input.replace(/^\/api/, "").split("?")[0];
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });

    const handler = table[`${method} ${path}`];
    const result = handler ? handler(body) : { status: 500, body: { error: `No mock for ${method} ${path}` } };
    return new Response(result.body === undefined ? null : JSON.stringify(result.body), {
      status: result.status,
      headers: { "Content-Type": "application/json" },
    });
  });
  return calls;
}
