import cors from "cors";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";
import type { Db } from "./db/index.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { createAuthRouter } from "./routes/auth.js";

/** The REST API. Real-time features are attached to the HTTP server separately. */
export function createApp(db: Db) {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.CLIENT_ORIGIN }));
  app.use(express.json({ limit: "50kb" }));

  app.get("/api/health", (_req, res) => {
    db.prepare("SELECT 1").get();
    res.json({ status: "ok" });
  });

  app.use("/api/auth", createAuthRouter(db));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
