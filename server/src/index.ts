import { createServer } from "node:http";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { openDatabase } from "./db/index.js";
import { EventBus } from "./realtime/bus.js";
import { attachRealtime } from "./realtime/socket.js";

const db = openDatabase(config.DATABASE_PATH);
const bus = new EventBus();
const server = createServer(createApp(db, bus));
const io = attachRealtime(server, db, bus, { corsOrigin: config.CLIENT_ORIGIN });

server.listen(config.PORT, () => {
  console.log(`Pulse server listening on http://localhost:${config.PORT}`);
});

function shutdown() {
  void io.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
