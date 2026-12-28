import { createServer } from "node:http";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { openDatabase } from "./db/index.js";

const db = openDatabase(config.DATABASE_PATH);
const server = createServer(createApp(db));

server.listen(config.PORT, () => {
  console.log(`Pulse server listening on http://localhost:${config.PORT}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
