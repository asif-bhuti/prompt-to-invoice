import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, "..", "..");

function parsePositiveInt(val, fallback) {
  const n = Number.parseInt(String(val ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function resolveConfig(rawEnv = process.env) {
  const nodeEnv = String(rawEnv.NODE_ENV || "development").trim();
  const isProduction = nodeEnv === "production";
  const mongoUri = String(rawEnv.MONGODB_URI || "").trim();

  let demoMode;
  if (rawEnv.DEMO_MODE === "true") {
    demoMode = true;
  } else if (rawEnv.DEMO_MODE === "false") {
    demoMode = false;
  } else {
    demoMode = !mongoUri && !isProduction;
  }

  let jwtSecret = String(rawEnv.JWT_SECRET || "").trim();
  let ephemeralJwtSecret = false;

  if (!jwtSecret) {
    if (isProduction || !demoMode) {
      throw new Error(
        "JWT_SECRET environment variable is required outside explicit non-production DEMO_MODE=true."
      );
    }
    jwtSecret = crypto.randomBytes(32).toString("hex");
    ephemeralJwtSecret = true;
  }

  const allowedOrigins = String(
    rawEnv.ALLOWED_ORIGINS ||
      "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4310,http://127.0.0.1:4310"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const geminiApiKey = String(rawEnv.GEMINI_API_KEY || "").trim();
  const enableLiveGemini =
    rawEnv.ENABLE_LIVE_GEMINI === "true" && geminiApiKey.length > 0;

  const uploadDir = rawEnv.UPLOAD_DIR
    ? path.resolve(rawEnv.UPLOAD_DIR)
    : path.join(BACKEND_ROOT, "uploads");

  const frontendDistDir = rawEnv.FRONTEND_DIST_DIR
    ? path.resolve(rawEnv.FRONTEND_DIST_DIR)
    : path.resolve(BACKEND_ROOT, "..", "frontend", "dist");

  return {
    nodeEnv,
    isProduction,
    port: parsePositiveInt(rawEnv.PORT, 4310),
    demoMode,
    mongoUri,
    useMemoryStore: demoMode || !mongoUri,
    jwtSecret,
    ephemeralJwtSecret,
    jwtExpiresIn: String(rawEnv.JWT_EXPIRES_IN || "24h").trim(),
    allowedOrigins,
    authRateLimitWindowMs: parsePositiveInt(
      rawEnv.AUTH_RATE_LIMIT_WINDOW_MS,
      15 * 60 * 1000
    ),
    authRateLimitMax: parsePositiveInt(rawEnv.AUTH_RATE_LIMIT_MAX, 10),
    aiRateLimitWindowMs: parsePositiveInt(
      rawEnv.AI_RATE_LIMIT_WINDOW_MS,
      60 * 1000
    ),
    aiRateLimitMax: parsePositiveInt(rawEnv.AI_RATE_LIMIT_MAX, 10),
    demoRateLimitMax: parsePositiveInt(rawEnv.DEMO_RATE_LIMIT_MAX, 30),
    enableLiveGemini,
    geminiApiKey,
    uploadDir,
    frontendDistDir,
  };
}
