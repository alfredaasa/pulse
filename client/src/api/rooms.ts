import type { MessagePage, MyRoom, Room } from "@pulse/shared";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";

export const roomKeys = {
  mine: ["rooms", "mine"] as const,
  all: ["rooms", "all"] as const,
  messages: (roomId: string) => ["rooms", roomId, "messages"] as const,
};

export type BrowseRoom = Room & { isMember: boolean };

export function useMyRooms() {
  return useQuery({
    queryKey: roomKeys.mine,
    queryFn: async () => (await api<{ rooms: MyRoom[] }>("GET", "/rooms/mine")).rooms,
  });
}

export function useAllRooms(enabled: boolean) {
  return useQuery({
    queryKey: roomKeys.all,
    queryFn: async () => (await api<{ rooms: BrowseRoom[] }>("GET", "/rooms")).rooms,
    enabled,
  });
}

export function useMessages(roomId: string) {
  return useInfiniteQuery({
    queryKey: roomKeys.messages(roomId),
    queryFn: ({ pageParam }) =>
      api<MessagePage>(
        "GET",
        `/rooms/${roomId}/messages?limit=50${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ""}`,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    // History is kept current by socket events; refetch only on remount.
    staleTime: Infinity,
  });
}

export function useCreateRoom() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; description?: string }) =>
      (await api<{ room: Room }>("POST", "/rooms", input)).room,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["rooms"] }),
  });
}

export function useJoinRoom() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (roomId: string) => (await api<{ room: Room }>("POST", `/rooms/${roomId}/join`)).room,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["rooms"] }),
  });
}

export function useLeaveRoom() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (roomId: string) => api<void>("POST", `/rooms/${roomId}/leave`),
    onSuccess: (_data, roomId) => {
      queryClient.setQueryData<MyRoom[]>(roomKeys.mine, (rooms) => rooms?.filter((r) => r.id !== roomId));
      queryClient.removeQueries({ queryKey: roomKeys.messages(roomId) });
      void queryClient.invalidateQueries({ queryKey: roomKeys.all });
    },
  });
}
