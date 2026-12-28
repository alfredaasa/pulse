import type { PublicUser } from "@pulse/shared";

/**
 * Tracks which users are currently viewing each room. A user can have several
 * tabs open, so we count sockets per user and only drop them from a room once
 * their last socket leaves.
 */
export class PresenceTracker {
  private rooms = new Map<string, Map<string, { user: PublicUser; sockets: Set<string> }>>();

  /** Returns true if this made the user newly present in the room. */
  add(roomId: string, user: PublicUser, socketId: string): boolean {
    let members = this.rooms.get(roomId);
    if (!members) {
      members = new Map();
      this.rooms.set(roomId, members);
    }
    const entry = members.get(user.id);
    if (entry) {
      entry.sockets.add(socketId);
      return false;
    }
    members.set(user.id, { user, sockets: new Set([socketId]) });
    return true;
  }

  /** Returns true if the user is no longer present in the room. */
  remove(roomId: string, userId: string, socketId: string): boolean {
    const members = this.rooms.get(roomId);
    const entry = members?.get(userId);
    if (!members || !entry) return false;

    entry.sockets.delete(socketId);
    if (entry.sockets.size > 0) return false;

    members.delete(userId);
    if (members.size === 0) this.rooms.delete(roomId);
    return true;
  }

  /** Removes the user from the room regardless of how many sockets they have. */
  evict(roomId: string, userId: string): boolean {
    const members = this.rooms.get(roomId);
    const removed = members?.delete(userId) ?? false;
    if (members?.size === 0) this.rooms.delete(roomId);
    return removed;
  }

  online(roomId: string): PublicUser[] {
    return [...(this.rooms.get(roomId)?.values() ?? [])]
      .map((entry) => entry.user)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }
}
