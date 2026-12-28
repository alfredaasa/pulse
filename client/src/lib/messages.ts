import type { Message, MessagePage, MyRoom } from "@pulse/shared";
import type { InfiniteData } from "@tanstack/react-query";

/**
 * Message history is cached as React Query infinite data: pages[0] is the
 * newest page, and each page's messages are in chronological order. These
 * helpers patch that structure immutably in response to socket events.
 */
export type History = InfiniteData<MessagePage, string | undefined>;

export function appendMessage(history: History | undefined, message: Message): History | undefined {
  if (!history) return history;
  const exists = history.pages.some((page) => page.messages.some((m) => m.id === message.id));
  if (exists) return history;

  const [newest, ...older] = history.pages;
  return {
    ...history,
    pages: [{ ...newest, messages: [...newest.messages, message] }, ...older],
  };
}

export function replaceMessage(history: History | undefined, message: Message): History | undefined {
  if (!history) return history;
  return {
    ...history,
    pages: history.pages.map((page) => ({
      ...page,
      messages: page.messages.map((m) => (m.id === message.id ? message : m)),
    })),
  };
}

export function removeMessage(history: History | undefined, messageId: string): History | undefined {
  if (!history) return history;
  return {
    ...history,
    pages: history.pages.map((page) => ({
      ...page,
      messages: page.messages.filter((m) => m.id !== messageId),
    })),
  };
}

/** All cached messages, oldest first. */
export function flattenHistory(history: History | undefined): Message[] {
  if (!history) return [];
  return [...history.pages].reverse().flatMap((page) => page.messages);
}

export type TimelineItem =
  | { type: "day"; key: string; label: string }
  | { type: "message"; key: string; message: Message; showHeader: boolean };

const GROUP_WINDOW_MS = 5 * 60 * 1000;

function dayLabel(date: Date, now: Date): string {
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }),
  });
}

/**
 * Inserts day separators and collapses consecutive messages from the same
 * author (within five minutes) so only the first shows the name and time.
 */
export function buildTimeline(messages: Message[], now = new Date()): TimelineItem[] {
  const items: TimelineItem[] = [];
  let previous: Message | undefined;

  for (const message of messages) {
    const date = new Date(message.createdAt);
    const prevDate = previous && new Date(previous.createdAt);

    if (!prevDate || prevDate.toDateString() !== date.toDateString()) {
      items.push({ type: "day", key: `day-${date.toDateString()}`, label: dayLabel(date, now) });
      previous = undefined;
    }

    const continues =
      previous !== undefined &&
      previous.author.id === message.author.id &&
      date.getTime() - new Date(previous.createdAt).getTime() < GROUP_WINDOW_MS;

    items.push({ type: "message", key: message.id, message, showHeader: !continues });
    previous = message;
  }
  return items;
}

/** Applies a "new message in room X" ping to the sidebar's room list. */
export function applyRoomActivity(
  rooms: MyRoom[] | undefined,
  activity: { roomId: string; authorId: string; at: string },
  context: { currentUserId: string; activeRoomId: string | undefined },
): MyRoom[] | undefined {
  if (!rooms) return rooms;
  const updated = rooms.map((room) => {
    if (room.id !== activity.roomId) return room;
    const countsAsUnread = activity.authorId !== context.currentUserId && room.id !== context.activeRoomId;
    return {
      ...room,
      lastMessageAt: activity.at,
      unreadCount: countsAsUnread ? room.unreadCount + 1 : room.unreadCount,
    };
  });
  return sortRooms(updated);
}

export function sortRooms(rooms: MyRoom[]): MyRoom[] {
  return [...rooms].sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt));
}
