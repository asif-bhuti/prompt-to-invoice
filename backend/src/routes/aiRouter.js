import express from "express";

export function createAiRouter({ aiController, requireAuth, limiters }) {
  const router = express.Router();
  // Always require valid Bearer JWT and rate-limit AI endpoint (S2)
  router.use(requireAuth);
  router.use(limiters.aiLimiter);

  router.post("/generate", aiController.generate);

  return router;
}
