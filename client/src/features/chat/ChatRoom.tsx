import type { Message } from "@pulse/shared";
import { useCallback, useMemo } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { useLeaveRoom, useMessages, useMyRooms } from "../../api/rooms";
import { Avatar } from "../../components/Avatar";
import { flattenHistory } from "../../lib/messages";
import { emitWithAck, useSocket } from "../../realtime/SocketProvider";
import { useRoomChannel } from "../../realtime/useRoomChannel";
import { Composer } from "./Composer";
import { MessageList } from "./MessageList";
import { TypingIndicator } from "./TypingIndicator";

export function ChatRoom({ onOpenSidebar }: { onOpenSidebar(): void }) {
  const { roomId = "" } = useParams();
  const { data: rooms, isPending: roomsPending } = useMyRooms();
  const room = rooms?.find((r) => r.id === roomId);

  if (roomsPending) return <div className="centered muted">Loading…</div>;
  if (!room) return <Navigate to="/" replace />;
  return <RoomView key={room.id} roomId={room.id} onOpenSidebar={onOpenSidebar} />;
}

function RoomView({ roomId, onOpenSidebar }: { roomId: string; onOpenSidebar(): void }) {
  const navigate = useNavigate();
  const { socket, status } = useSocket();
  const { data: rooms } = useMyRooms();
  const room = rooms!.find((r) => r.id === roomId)!;
  const history = useMessages(roomId);
  const { online, typing } = useRoomChannel(roomId);
  const leaveRoom = useLeaveRoom();

  const messages = useMemo(() => flattenHistory(history.data), [history.data]);

  const send = useCallback(
    async (body: string) => {
      if (!socket) throw new Error("Not connected");
      await emitWithAck((ack) => socket.emit("message:send", { roomId, body }, ack));
    },
    [socket, roomId],
  );

  const setTyping = useCallback(
    (isTyping: boolean) => socket?.emit("typing:set", { roomId, isTyping }),
    [socket, roomId],
  );

  const edit = useCallback(
    async (message: Message, body: string) => {
      if (!socket) throw new Error("Not connected");
      await emitWithAck((ack) => socket.emit("message:edit", { messageId: message.id, body }, ack));
    },
    [socket],
  );

  const remove = useCallback(
    (message: Message) => socket?.emit("message:delete", { messageId: message.id }, () => {}),
    [socket],
  );

  const loadOlder = useCallback(() => {
    if (history.hasNextPage && !history.isFetchingNextPage) void history.fetchNextPage();
  }, [history]);

  function handleLeave() {
    if (!window.confirm(`Leave #${room.slug}?`)) return;
    leaveRoom.mutate(room.id, { onSuccess: () => navigate("/", { replace: true }) });
  }

  return (
    <section className="room" aria-label={`#${room.slug}`}>
      <header className="room-header">
        <button type="button" className="btn btn-ghost btn-sm menu-button" onClick={onOpenSidebar} aria-label="Show rooms">
          ☰
        </button>
        <div className="room-title">
          <h1>#{room.slug}</h1>
          <p className="muted">
            {room.description || room.name} · {room.memberCount} member{room.memberCount === 1 ? "" : "s"}
          </p>
        </div>
        <div className="presence" aria-label={`${online.length} here now`}>
          <div className="presence-avatars">
            {online.slice(0, 5).map((user) => (
              <span key={user.id} title={user.displayName}>
                <Avatar user={user} size={28} online />
              </span>
            ))}
          </div>
          <span className="muted presence-count">{online.length} here</span>
        </div>
        {room.slug !== "general" && (
          <button type="button" className="btn btn-sm" onClick={handleLeave}>
            Leave
          </button>
        )}
      </header>

      {history.isPending ? (
        <div className="message-scroll centered-inline muted">Loading messages…</div>
      ) : history.isError ? (
        <div className="message-scroll centered-inline error-text">Could not load messages.</div>
      ) : (
        <MessageList
          messages={messages}
          hasOlder={Boolean(history.hasNextPage)}
          loadingOlder={history.isFetchingNextPage}
          onLoadOlder={loadOlder}
          onEdit={edit}
          onDelete={remove}
        />
      )}

      <TypingIndicator users={typing} />
      <Composer roomName={room.slug} disabled={status !== "connected"} onSend={send} onTyping={setTyping} />
    </section>
  );
}
