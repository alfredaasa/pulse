import { EventEmitter } from "node:events";
import type { PublicUser } from "@pulse/shared";

/**
 * Domain events raised by REST handlers. The Socket.io layer listens to these
 * and fans them out to connected clients, which keeps HTTP routes unaware of
 * sockets (and testable without them).
 */
export interface BusEvents {
  "member-joined": [{ roomId: string; user: PublicUser; memberCount: number }];
  "member-left": [{ roomId: string; userId: string; memberCount: number }];
}

export class EventBus extends EventEmitter<BusEvents> {}
