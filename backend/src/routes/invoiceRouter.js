import express from "express";

export function createInvoiceRouter({ invoiceController, requireAuth }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get("/", invoiceController.getInvoices);
  router.post("/", invoiceController.createInvoice);
  router.get("/:id", invoiceController.getInvoiceById);
  router.put("/:id", invoiceController.updateInvoice);
  router.delete("/:id", invoiceController.deleteInvoice);

  return router;
}
