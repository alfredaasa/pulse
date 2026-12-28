import type { ServerToClientEvents } from "@pulse/shared";
import type { ChatSocket } from "../realtime/SocketProvider";

type Listener = (...args: unknown[]) => void;
type AckHandler = (...args: unknown[]) => unknown;

/**
 * An in-memory stand-in for a Socket.io client. Tests can push server events
 * with `receive`, inspect what the app emitted, and script ack replies.
 */
export class FakeSocket {
  connected = true;
  emitted: { event: string; args: unknown[] }[] = [];
  private listeners = new Map<string, Set<Listener>>();
  private ackHandlers = new Map<string, AckHandler>();

  io = { on: () => {}, off: () => {} };

  on(event: string, listener: Listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(listener);
    return this;
  }

  off(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    this.emitted.push({ event, args });
    const ack = args.at(-1);
    if (typeof ack === "function") {
      const handler = this.ackHandlers.get(event);
      const data = handler ? handler(...args.slice(0, -1)) : undefined;
      queueMicrotask(() => ack(data instanceof Error ? { ok: false, error: data.message } : { ok: true, data }));
    }
    return this;
  }

  disconnect() {
    this.connected = false;
    return this;
  }

  /** Scripts the acknowledgement payload for an emitted event. Return an Error to fail it. */
  onAck(event: string, handler: AckHandler) {
    this.ackHandlers.set(event, handler);
  }

  /** Simulates the server sending an event. */
  receive<E extends keyof ServerToClientEvents>(event: E, ...args: Parameters<ServerToClientEvents[E]>) {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }

  emittedEvents(name: string) {
    return this.emitted.filter((e) => e.event === name).map((e) => e.args);
  }

  asSocket(): ChatSocket {
    return this as unknown as ChatSocket;
  }
}
