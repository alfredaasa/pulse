import type { ClientToServerEvents, ServerToClientEvents } from "@pulse/shared";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";

export type ChatSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type ConnectionStatus = "connecting" | "connected" | "disconnected";

interface SocketContextValue {
  socket: ChatSocket | null;
  status: ConnectionStatus;
}

const SocketContext = createContext<SocketContextValue>({ socket: null, status: "disconnected" });

/** Connects to the same origin (Vite proxies /socket.io to the API in development). */
export const defaultSocketFactory = (token: string): ChatSocket =>
  io({ auth: { token }, transports: ["websocket", "polling"] });

interface Props {
  token: string;
  children: ReactNode;
  /** Swappable for tests. */
  factory?: (token: string) => ChatSocket;
}

export function SocketProvider({ token, children, factory = defaultSocketFactory }: Props) {
  const [socket, setSocket] = useState<ChatSocket | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");

  useEffect(() => {
    const instance = factory(token);
    const onConnect = () => setStatus("connected");
    const onDisconnect = () => setStatus("disconnected");
    const onError = () => setStatus("disconnected");

    instance.on("connect", onConnect);
    instance.on("disconnect", onDisconnect);
    instance.on("connect_error", onError);
    if (instance.connected) setStatus("connected");
    setSocket(instance);

    return () => {
      instance.off("connect", onConnect);
      instance.off("disconnect", onDisconnect);
      instance.off("connect_error", onError);
      instance.disconnect();
      setSocket(null);
    };
  }, [token, factory]);

  return <SocketContext.Provider value={{ socket, status }}>{children}</SocketContext.Provider>;
}

export function useSocket(): SocketContextValue {
  return useContext(SocketContext);
}

/** Emits an event and resolves with the server's acknowledgement payload. */
export function emitWithAck<T>(
  emit: (ack: (res: { ok: true; data: T } | { ok: false; error: string }) => void) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    emit((res) => (res.ok ? resolve(res.data) : reject(new Error(res.error))));
  });
}
