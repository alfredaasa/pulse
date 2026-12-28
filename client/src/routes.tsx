import type { RouteObject } from "react-router";
import { RedirectIfAuthenticated, RequireAuth } from "./auth/guards";
import { ChatLayout, DefaultRoomRedirect } from "./features/chat/ChatLayout";
import { RoomRoute } from "./features/chat/RoomRoute";
import { AuthPage } from "./pages/AuthPage";
import type { ChatSocket } from "./realtime/SocketProvider";

export function createRoutes(socketFactory?: (token: string) => ChatSocket): RouteObject[] {
  return [
    {
      path: "/",
      element: (
        <RequireAuth>
          <ChatLayout socketFactory={socketFactory} />
        </RequireAuth>
      ),
      children: [
        { index: true, element: <DefaultRoomRedirect /> },
        { path: "rooms/:roomId", element: <RoomRoute /> },
      ],
    },
    {
      path: "/login",
      element: (
        <RedirectIfAuthenticated>
          <AuthPage mode="login" />
        </RedirectIfAuthenticated>
      ),
    },
    {
      path: "/register",
      element: (
        <RedirectIfAuthenticated>
          <AuthPage mode="register" />
        </RedirectIfAuthenticated>
      ),
    },
    { path: "*", element: <main className="centered muted">Page not found.</main> },
  ];
}

export const routes = createRoutes();
