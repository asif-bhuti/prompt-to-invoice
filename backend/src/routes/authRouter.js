import express from "express";

export function createAuthRouter({ authController, requireAuth, limiters }) {
  const router = express.Router();

  router.post("/register", limiters.authLimiter, authController.register);
  router.post("/login", limiters.authLimiter, authController.login);
  router.post("/demo-session", limiters.demoLimiter, authController.demoSession);
  router.post("/reset-demo", requireAuth, limiters.demoLimiter, authController.resetDemo);
  router.get("/me", requireAuth, authController.me);

  return router;
}
