import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { resolveConfig } from "./src/config/env.js";
import { connectDB } from "./src/config/db.js";
import { createApp } from "./src/app.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "..", ".env") });
dotenv.config({ path: path.resolve(__dirname, ".env") });

async function start() {
  const config = resolveConfig(process.env);

  // Await database connection cleanly before listening when running MongoDB (N3)
  if (!config.useMemoryStore) {
    await connectDB(config.mongoUri);
  }

  const { app } = createApp({ config });

  const server = app.listen(config.port, "0.0.0.0", () => {
    console.info(
      JSON.stringify({
        event: "server_started",
        port: config.port,
        mode: config.demoMode ? "demo" : "production",
        store: config.useMemoryStore ? "memory" : "mongodb",
        liveGeminiEnabled: config.enableLiveGemini,
        ts: new Date().toISOString(),
      })
    );
  });

  const shutdown = (signal) => {
    console.info(
      JSON.stringify({ event: "server_shutdown", signal, ts: new Date().toISOString() })
    );
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

start().catch((err) => {
  console.error(
    JSON.stringify({
      event: "startup_failed",
      message: err?.message || "Unknown startup error",
      ts: new Date().toISOString(),
    })
  );
  process.exit(1);
});
