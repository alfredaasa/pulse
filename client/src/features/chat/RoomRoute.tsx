import { useOutletContext } from "react-router";
import { ChatRoom } from "./ChatRoom";

export function RoomRoute() {
  const { openSidebar } = useOutletContext<{ openSidebar(): void }>();
  return <ChatRoom onOpenSidebar={openSidebar} />;
}
