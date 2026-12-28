import { RedirectIfAuthenticated, RequireAuth } from "./auth/guards";
import { AuthPage } from "./pages/AuthPage";

export const routes = [
  {
    path: "/",
    element: (
      <RequireAuth>
        <main className="centered muted">Chat coming soon.</main>
      </RequireAuth>
    ),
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
