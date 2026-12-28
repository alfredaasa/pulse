import { useState } from "react";
import { Navigate, Outlet, useMatch } from "react-router";
import { useMyRooms } from "../../api/rooms";
import { useAuth } from "../../auth/AuthContext";
import { type ChatSocket, SocketProvider } from "../../realtime/SocketProvider";
import { useRoomActivity } from "../../realtime/useRoomActivity";
import { BrowseRooms } from "./BrowseRooms";
import { Sidebar } from "./Sidebar";

export function ChatLayout({ socketFactory }: { socketFactory?: (token: string) => ChatSocket }) {
  const { token } = useAuth();
  if (!token) return null;

  return (
    <SocketProvider token={token} factory={socketFactory}>
      <ChatShell />
    </SocketProvider>
  );
}

function ChatShell() {
  const { user } = useAuth();
  const match = useMatch("/rooms/:roomId");
  const activeRoomId = match?.params.roomId;
  const [browsing, setBrowsing] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useRoomActivity(user!.id, activeRoomId);

  return (
    <div className={`chat ${sidebarOpen ? "sidebar-open" : ""}`}>
      <Sidebar onBrowse={() => setBrowsing(true)} onNavigate={() => setSidebarOpen(false)} />
      <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} aria-hidden />
      <main className="chat-main">
        <Outlet context={{ openSidebar: () => setSidebarOpen(true) }} />
      </main>
      {browsing && <BrowseRooms onClose={() => setBrowsing(false)} />}
    </div>
  );
}

/** "/" → the most recently active room. */
export function DefaultRoomRedirect() {
  const { data: rooms, isPending } = useMyRooms();
  if (isPending) return <div className="centered muted">Loading…</div>;
  if (!rooms?.length) return <div className="centered muted">Join a room to start chatting.</div>;
  return <Navigate to={`/rooms/${rooms[0].id}`} replace />;
}
