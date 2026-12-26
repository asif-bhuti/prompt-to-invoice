import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import helmet from "helmet";

import { resolveConfig } from "./config/env.js";
import { createStore } from "./store/index.js";
import { createRequestIdMiddleware } from "./middleware/requestId.js";
import { createRequireAuth } from "./middleware/requireAuth.js";
import { createRateLimiters } from "./middleware/rateLimiters.js";
import { createProfileUploadMiddleware } from "./middleware/upload.js";
import { createAuthController } from "./controllers/authController.js";
import { createInvoiceController } from "./controllers/invoiceController.js";
import { createBusinessProfileController } from "./controllers/businessProfileController.js";
import { createAiController } from "./controllers/aiController.js";
import { createHealthController } from "./controllers/healthController.js";
import { createAuthRouter } from "./routes/authRouter.js";
import { createInvoiceRouter } from "./routes/invoiceRouter.js";
import { createBusinessProfileRouter } from "./routes/businessProfileRouter.js";
import { createAiRouter } from "./routes/aiRouter.js";

export function createApp(options = {}) {
  const config = options.config || resolveConfig(options.env || process.env);
  const store = options.store || createStore(config);
  const logger = options.logger || console;

  if (config.ephemeralJwtSecret && process.env.NODE_ENV !== "test") {
    logger.warn(
      JSON.stringify({
        event: "ephemeral_demo_jwt_secret",
        message:
          "JWT_SECRET not set in DEMO_MODE=true. Generated a 256-bit runtime signing secret for this session.",
      })
    );
  }

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(createRequestIdMiddleware(logger));

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          "default-src": ["'self'"],
          "script-src": ["'self'"],
          "style-src": [
            "'self'",
            "'unsafe-inline'",
            "https://fonts.googleapis.com",
          ],
          "font-src": ["'self'", "https://fonts.gstatic.com"],
          "img-src": ["'self'", "data:"],
          "connect-src": ["'self'"],
          "object-src": ["'none'"],
          "frame-ancestors": ["'none'"],
          "upgrade-insecure-requests": null,
        },
      },
      crossOriginResourcePolicy: { policy: "same-origin" },
    })
  );

  const allowedSet = new Set(config.allowedOrigins);
  app.use(
    cors((req, cb) => {
      const origin = req.header("Origin");
      const reqHost = req.get("host");
      const sameOrigin =
        Boolean(origin && reqHost) &&
        (origin === `${req.protocol}://${reqHost}` ||
          origin === `https://${reqHost}` ||
          origin === `http://${reqHost}`);
      const allowed = !origin || sameOrigin || allowedSet.has(origin);
      cb(null, {
        origin: allowed,
        credentials: false,
        methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
      });
    })
  );

  // Built-in Express 5 parsers with 1 MB cap (N1, no body-parser dep)
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "1mb", extended: true }));

  // Auto-created uploads directory served with strict nosniff header (S3)
  fs.mkdirSync(config.uploadDir, { recursive: true });
  app.use(
    "/uploads",
    express.static(config.uploadDir, {
      dotfiles: "deny",
      index: false,
      maxAge: "1d",
      setHeaders: (res) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      },
    })
  );

  const requireAuth = createRequireAuth(config);
  const limiters = createRateLimiters(config);
  const uploadMiddleware = createProfileUploadMiddleware(config);

  const authController = createAuthController({ store, config, logger });
  const invoiceController = createInvoiceController({ store, logger });
  const businessProfileController = createBusinessProfileController({
    store,
    logger,
  });
  const aiController = createAiController({ store, config, logger });
  const healthController = createHealthController({ store, config });

  app.get("/api/health", healthController.getHealth);
  app.use("/api/auth", createAuthRouter({ authController, requireAuth, limiters }));
  app.use("/api/invoices", createInvoiceRouter({ invoiceController, requireAuth }));
  const profileRouter = createBusinessProfileRouter({
    businessProfileController,
    requireAuth,
    uploadMiddleware,
  });
  app.use("/api/business-profile", profileRouter);
  app.use("/api/businessProfile", profileRouter);
  app.use("/api/ai", createAiRouter({ aiController, requireAuth, limiters }));

  // JSON 404 for unknown API paths
  app.use("/api", (_req, res) => {
    res.status(404).json({
      success: false,
      message: "API endpoint not found.",
    });
  });

  // Serve built frontend bundle when available (single-port production deploy)
  const indexHtmlPath = path.join(config.frontendDistDir, "index.html");
  if (fs.existsSync(indexHtmlPath)) {
    app.use(
      express.static(config.frontendDistDir, {
        index: false,
        maxAge: "1h",
      })
    );
    app.use((req, res, next) => {
      if (
        req.method === "GET" &&
        !req.path.startsWith("/api") &&
        !req.path.startsWith("/uploads")
      ) {
        return res.sendFile(indexHtmlPath);
      }
      return next();
    });
  } else {
    app.get("/", (_req, res) => {
      res.status(200).json({
        success: true,
        service: "prompt-to-invoice-api",
        mode: config.demoMode ? "demo" : "production",
        health: "/api/health",
      });
    });
  }

  // Generic error handler: never leaks internal err.message or stack (S8)
  app.use((err, req, res, _next) => {
    if (err && err.type === "entity.too.large") {
      return res.status(413).json({
        success: false,
        message: "Request payload exceeds the 1 MB limit.",
      });
    }
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({
        success: false,
        message: "Malformed JSON request body.",
      });
    }
    logger.error(
      JSON.stringify({
        event: "unhandled_error",
        requestId: req.requestId,
        message: err?.message || "Unknown server error",
      })
    );
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  });

  return { app, config, store };
}
