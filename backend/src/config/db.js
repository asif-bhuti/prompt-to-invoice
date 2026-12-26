import mongoose from "mongoose";

let listenersAttached = false;

export async function connectDB(
  mongoUri,
  { maxRetries = 4, baseDelayMs = 500, logger = console } = {}
) {
  if (!mongoUri) {
    throw new Error("MONGODB_URI is required when connecting to MongoDB.");
  }

  if (!listenersAttached) {
    listenersAttached = true;
    mongoose.connection.on("disconnected", () => {
      logger.warn(
        JSON.stringify({ event: "db_disconnected", ts: new Date().toISOString() })
      );
    });
    mongoose.connection.on("reconnected", () => {
      logger.info(
        JSON.stringify({ event: "db_reconnected", ts: new Date().toISOString() })
      );
    });
    mongoose.connection.on("error", (err) => {
      logger.error(
        JSON.stringify({
          event: "db_error",
          message: err?.message || "Unknown database error",
          ts: new Date().toISOString(),
        })
      );
    });
  }

  let lastError = null;
  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: 5000,
      });
      logger.info(
        JSON.stringify({
          event: "db_connected",
          attempt,
          ts: new Date().toISOString(),
        })
      );
      return mongoose.connection;
    } catch (err) {
      lastError = err;
      logger.warn(
        JSON.stringify({
          event: "db_connect_retry",
          attempt,
          maxRetries,
          message: err?.message || "Connection attempt failed",
          ts: new Date().toISOString(),
        })
      );
      if (attempt < maxRetries) {
        const delay = baseDelayMs * 2 ** (attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError || new Error("Unable to establish MongoDB connection.");
}
