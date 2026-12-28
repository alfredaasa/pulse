import type { MyRoom } from "@pulse/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { roomKeys } from "../api/rooms";
import { applyRoomActivity } from "../lib/messages";
import { useSocket } from "./SocketProvider";

/** Keeps the sidebar's unread badges, ordering, and member counts live. */
export function useRoomActivity(currentUserId: string, activeRoomId: string | undefined) {
  const { socket } = useSocket();
  const queryClient = useQueryClient();
  const activeRef = useRef(activeRoomId);
  activeRef.current = activeRoomId;

  useEffect(() => {
    if (!socket) return;

    const onActivity = (activity: { roomId: string; authorId: string; at: string }) => {
      const known = queryClient.getQueryData<MyRoom[]>(roomKeys.mine)?.some((r) => r.id === activity.roomId);
      if (!known) {
        void queryClient.invalidateQueries({ queryKey: roomKeys.mine });
        return;
      }
      queryClient.setQueryData<MyRoom[]>(roomKeys.mine, (rooms) =>
        applyRoomActivity(rooms, activity, { currentUserId, activeRoomId: activeRef.current }),
      );
    };

    const onMemberCount = ({ roomId, memberCount }: { roomId: string; memberCount: number }) => {
      queryClient.setQueryData<MyRoom[]>(roomKeys.mine, (rooms) =>
        rooms?.map((room) => (room.id === roomId ? { ...room, memberCount } : room)),
      );
    };

    // After a reconnect we may have missed events, so resync from the server.
    const onReconnect = () => void queryClient.invalidateQueries({ queryKey: ["rooms"] });

    socket.on("room:activity", onActivity);
    socket.on("room:member-joined", onMemberCount);
    socket.on("room:member-left", onMemberCount);
    socket.io.on("reconnect", onReconnect);
    return () => {
      socket.off("room:activity", onActivity);
      socket.off("room:member-joined", onMemberCount);
      socket.off("room:member-left", onMemberCount);
      socket.io.off("reconnect", onReconnect);
    };
  }, [socket, queryClient, currentUserId]);
}
