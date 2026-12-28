/**
 * The contract between the Pulse client and server.
 *
 * This package is types-only, with no runtime code, so both sides can import it
 * with `import type` and nothing needs to be built or bundled.
 */

// ---------------------------------------------------------------------------
// Domain models (as sent over the wire)
// ---------------------------------------------------------------------------

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
}

export interface Room {
  id: string;
  name: string;
  slug: string;
  description: string;
  createdBy: string;
  createdAt: string;
  memberCount: number;
}

/** A room as seen by a member, with their unread count. */
export interface MyRoom extends Room {
  unreadCount: number;
  lastMessageAt: string | null;
}

export interface Message {
  id: string;
  roomId: string;
  author: PublicUser;
  body: string;
  createdAt: string;
  editedAt: string | null;
}

// ---------------------------------------------------------------------------
// REST payloads
// ---------------------------------------------------------------------------

export interface AuthResponse {
  user: PublicUser;
  token: string;
}

export interface MessagePage {
  messages: Message[];
  /** Pass as `before` to load the previous page, or null when there is no more history. */
  nextCursor: string | null;
}

export interface ApiErrorBody {
  error: string;
  details?: { path: string; message: string }[];
}

// ---------------------------------------------------------------------------
// Socket.io events
// ---------------------------------------------------------------------------

/** Reply passed to a client's acknowledgement callback. */
export type Ack<T = undefined> = (response: { ok: true; data: T } | { ok: false; error: string }) => void;

export interface PresencePayload {
  roomId: string;
  online: PublicUser[];
}

export interface TypingPayload {
  roomId: string;
  user: PublicUser;
  isTyping: boolean;
}

export interface ServerToClientEvents {
  "message:new": (message: Message) => void;
  "message:updated": (message: Message) => void;
  "message:deleted": (payload: { roomId: string; messageId: string }) => void;
  "presence:update": (payload: PresencePayload) => void;
  "typing:update": (payload: TypingPayload) => void;
  "room:member-joined": (payload: { roomId: string; user: PublicUser; memberCount: number }) => void;
  "room:member-left": (payload: { roomId: string; userId: string; memberCount: number }) => void;
  /** Sent to every member of a room when it gets a new message, so unread badges stay current. */
  "room:activity": (payload: { roomId: string; authorId: string; at: string }) => void;
}

export interface ClientToServerEvents {
  /** Subscribe to a room's live events. The user must already be a member. */
  "room:watch": (roomId: string, ack: Ack<PresencePayload>) => void;
  "room:unwatch": (roomId: string) => void;
  "message:send": (payload: { roomId: string; body: string }, ack: Ack<Message>) => void;
  "message:edit": (payload: { messageId: string; body: string }, ack: Ack<Message>) => void;
  "message:delete": (payload: { messageId: string }, ack: Ack) => void;
  "typing:set": (payload: { roomId: string; isTyping: boolean }) => void;
  /** Marks everything in the room up to now as read. */
  "room:read": (roomId: string) => void;
}
