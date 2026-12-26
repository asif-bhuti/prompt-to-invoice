import express from "express";

export function createBusinessProfileRouter({
  businessProfileController,
  requireAuth,
  uploadMiddleware,
}) {
  const router = express.Router();
  router.use(requireAuth);

  router.get("/me", businessProfileController.getMyBusinessProfile);
  router.post("/", uploadMiddleware, businessProfileController.upsertBusinessProfile);
  router.put("/", uploadMiddleware, businessProfileController.upsertBusinessProfile);
  router.put("/:id", uploadMiddleware, businessProfileController.updateBusinessProfileById);

  return router;
}
