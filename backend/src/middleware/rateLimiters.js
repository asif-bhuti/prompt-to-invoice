import { rateLimit } from "express-rate-limit";

export function createRateLimiters(config) {
  const authLimiter = rateLimit({
    windowMs: config.authRateLimitWindowMs,
    max: config.authRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message: "Too many authentication attempts. Please wait and try again.",
      });
    },
  });

  const aiLimiter = rateLimit({
    windowMs: config.aiRateLimitWindowMs,
    max: config.aiRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message: "Rate limit exceeded for invoice prompt generation.",
      });
    },
  });

  const demoLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: config.demoRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message: "Too many demo session requests. Please try again shortly.",
      });
    },
  });

  return { authLimiter, aiLimiter, demoLimiter };
}
