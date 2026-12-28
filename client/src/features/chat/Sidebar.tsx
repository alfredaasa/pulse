import { NavLink } from "react-router";
import { useMyRooms } from "../../api/rooms";
import { useAuth } from "../../auth/AuthContext";
import { Avatar } from "../../components/Avatar";
import { useSocket } from "../../realtime/SocketProvider";

interface Props {
  onBrowse(): void;
  onNavigate(): void;
}

const statusLabel = { connected: "Connected", connecting: "Connecting…", disconnected: "Offline — reconnecting" };

export function Sidebar({ onBrowse, onNavigate }: Props) {
  const { user, logout } = useAuth();
  const { status } = useSocket();
  const { data: rooms, isPending } = useMyRooms();

  return (
    <aside className="sidebar" aria-label="Rooms">
      <div className="sidebar-brand">
        <img src="/favicon.svg" alt="" width={28} height={28} />
        Pulse
      </div>

      <div className="sidebar-section">
        <span>Rooms</span>
        <button type="button" className="sidebar-action" onClick={onBrowse} aria-label="Browse or create rooms">
          +
        </button>
      </div>

      <nav className="room-list">
        {isPending && <p className="sidebar-muted">Loading…</p>}
        {rooms?.map((room) => (
          <NavLink
            key={room.id}
            to={`/rooms/${room.id}`}
            onClick={onNavigate}
            className={({ isActive }) => `room-link ${isActive ? "is-active" : ""} ${room.unreadCount ? "has-unread" : ""}`}
          >
            <span className="room-hash">#</span>
            <span className="room-name">{room.slug}</span>
            {room.unreadCount > 0 && (
              <span className="unread-badge" aria-label={`${room.unreadCount} unread`}>
                {room.unreadCount > 99 ? "99+" : room.unreadCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {user && (
        <div className="sidebar-footer">
          <Avatar user={user} size={32} />
          <div className="sidebar-user">
            <strong>{user.displayName}</strong>
            <span className={`connection is-${status}`}>{statusLabel[status]}</span>
          </div>
          <button type="button" className="btn btn-ghost btn-sm sidebar-logout" onClick={logout}>
            Log out
          </button>
        </div>
      )}
    </aside>
  );
}
