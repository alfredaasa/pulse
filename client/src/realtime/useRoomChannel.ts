import type { Message, MyRoom, PublicUser, TypingPayload } from "@pulse/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { roomKeys } from "../api/rooms";
import { appendMessage, type History, removeMessage, replaceMessage } from "../lib/messages";
import { useSocket } from "./SocketProvider";

const TYPING_TTL_MS = 6000;

/**
 * Subscribes to one room while mounted: keeps its cached history in sync,
 * tracks who is online and who is typing, and marks the room as read.
 */
export function useRoomChannel(roomId: string) {
  const { socket, status } = useSocket();
  const queryClient = useQueryClient();
  const [online, setOnline] = useState<PublicUser[]>([]);
  const [typing, setTyping] = useState<PublicUser[]>([]);

  useEffect(() => {
    if (!socket || status !== "connected") return;
    const key = roomKeys.messages(roomId);
    const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

    const markRead = () => {
      socket.emit("room:read", roomId);
      queryClient.setQueryData<MyRoom[]>(roomKeys.mine, (rooms) =>
        rooms?.map((room) => (room.id === roomId ? { ...room, unreadCount: 0 } : room)),
      );
    };

    const stopTyping = (userId: string) => {
      clearTimeout(typingTimers.get(userId));
      typingTimers.delete(userId);
      setTyping((users) => users.filter((u) => u.id !== userId));
    };

    const onMessage = (message: Message) => {
      if (message.roomId !== roomId) return;
      queryClient.setQueryData<History>(key, (history) => appendMessage(history, message));
      stopTyping(message.author.id);
      if (document.visibilityState === "visible") markRead();
    };
    const onUpdated = (message: Message) => {
      if (message.roomId === roomId) queryClient.setQueryData<History>(key, (h) => replaceMessage(h, message));
    };
    const onDeleted = (payload: { roomId: string; messageId: string }) => {
      if (payload.roomId === roomId) queryClient.setQueryData<History>(key, (h) => removeMessage(h, payload.messageId));
    };
    const onPresence = (payload: { roomId: string; online: PublicUser[] }) => {
      if (payload.roomId === roomId) setOnline(payload.online);
    };
    const onTyping = ({ roomId: id, user, isTyping }: TypingPayload) => {
      if (id !== roomId) return;
      if (!isTyping) return stopTyping(user.id);
      clearTimeout(typingTimers.get(user.id));
      typingTimers.set(user.id, setTimeout(() => stopTyping(user.id), TYPING_TTL_MS));
      setTyping((users) => (users.some((u) => u.id === user.id) ? users : [...users, user]));
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") markRead();
    };

    socket.on("message:new", onMessage);
    socket.on("message:updated", onUpdated);
    socket.on("message:deleted", onDeleted);
    socket.on("presence:update", onPresence);
    socket.on("typing:update", onTyping);
    document.addEventListener("visibilitychange", onVisible);

    socket.emit("room:watch", roomId, (res) => {
      if (res.ok) setOnline(res.data.online);
    });
    markRead();

    return () => {
      socket.emit("room:unwatch", roomId);
      socket.off("message:new", onMessage);
      socket.off("message:updated", onUpdated);
      socket.off("message:deleted", onDeleted);
      socket.off("presence:update", onPresence);
      socket.off("typing:update", onTyping);
      document.removeEventListener("visibilitychange", onVisible);
      typingTimers.forEach(clearTimeout);
      setTyping([]);
      setOnline([]);
    };
  }, [socket, status, roomId, queryClient]);

  return { online, typing };
}
