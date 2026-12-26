import crypto from "node:crypto";
import {
  computeTotals,
  MAX_SEARCH_LENGTH,
  normalizeClient,
  normalizeCurrency,
  normalizeStatus,
  parseItemField,
  sanitizeAssetUrl,
  sanitizeItems,
  VALID_STATUSES,
} from "../services/invoiceMath.js";

async function generateTenantInvoiceNumber(store, owner, attempts = 8) {
  const year = new Date().getUTCFullYear();
  for (let i = 0; i < attempts; i += 1) {
    const suffix = crypto.randomInt(100000, 999999);
    const candidate = `INV-${year}-${suffix}`;
    const exists = await store.invoiceNumberExistsForOwner(owner, candidate);
    if (!exists) return candidate;
  }
  return `INV-${year}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

export function createInvoiceController({ store, logger = console }) {
  return {
    async createInvoice(req, res) {
      try {
        const owner = req.userId;
        const body = req.body || {};

        const parsedItems = Array.isArray(body.items)
          ? body.items
          : parseItemField(body.items);
        const items = sanitizeItems(parsedItems);

        if (items.length === 0) {
          return res.status(400).json({
            success: false,
            message: "At least one invoice item with a description is required.",
          });
        }

        const taxPercentInput =
          body.taxPercent ?? body.defaultTaxPercent ?? 0;
        const totals = computeTotals(items, taxPercentInput);

        const explicitNumber =
          typeof body.invoiceNumber === "string" && body.invoiceNumber.trim()
            ? body.invoiceNumber.trim().slice(0, 64)
            : null;

        if (explicitNumber) {
          const exists = await store.invoiceNumberExistsForOwner(
            owner,
            explicitNumber
          );
          if (exists) {
            return res.status(409).json({
              success: false,
              message: "Invoice number already exists for this account.",
            });
          }
        }

        const basePayload = {
          issueDate:
            typeof body.issueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.issueDate.trim())
              ? body.issueDate.trim()
              : new Date().toISOString().slice(0, 10),
          dueDate:
            typeof body.dueDate === "string" ? body.dueDate.trim().slice(0, 24) : "",
          fromBusinessName: String(body.fromBusinessName || "").trim().slice(0, 160),
          fromEmail: String(body.fromEmail || "").trim().slice(0, 254),
          fromAddress: String(body.fromAddress || "").trim().slice(0, 400),
          fromPhone: String(body.fromPhone || "").trim().slice(0, 60),
          fromTaxId: String(body.fromTaxId || body.fromGst || "").trim().slice(0, 80),
          client: normalizeClient(body.client),
          items,
          currency: normalizeCurrency(body.currency, "GBP"),
          status: normalizeStatus(body.status, "draft"),
          taxPercent: totals.taxPercent,
          subtotal: totals.subtotal,
          tax: totals.tax,
          total: totals.total,
          logoDataUrl: sanitizeAssetUrl(body.logoDataUrl ?? body.logo, {
            allowDataUrl: true,
          }),
          stampDataUrl: sanitizeAssetUrl(body.stampDataUrl ?? body.stamp, {
            allowDataUrl: true,
          }),
          signatureDataUrl: sanitizeAssetUrl(
            body.signatureDataUrl ?? body.signature,
            { allowDataUrl: true }
          ),
          signatureName: String(body.signatureName || "").trim().slice(0, 120),
          signatureTitle: String(body.signatureTitle || "").trim().slice(0, 120),
          notes: String(body.notes ?? body.aiSource ?? "").trim().slice(0, 2000),
        };

        let invoiceNumber =
          explicitNumber || (await generateTenantInvoiceNumber(store, owner));
        let saved = null;

        // Atomic duplicate-key retry loop for concurrent inserts (F2/S7)
        for (let attempt = 0; attempt < 6; attempt += 1) {
          try {
            saved = await store.createInvoice(owner, {
              ...basePayload,
              invoiceNumber,
            });
            break;
          } catch (err) {
            const isDup = err && err.code === 11000;
            if (isDup) {
              if (explicitNumber) {
                return res.status(409).json({
                  success: false,
                  message: "Invoice number already exists for this account.",
                });
              }
              invoiceNumber = await generateTenantInvoiceNumber(store, owner);
              continue;
            }
            throw err;
          }
        }

        if (!saved) {
          return res.status(500).json({
            success: false,
            message: "Unable to create invoice.",
          });
        }

        return res.status(201).json({
          success: true,
          message: "Invoice created.",
          data: saved,
        });
      } catch (err) {
        logger.error(
          JSON.stringify({
            event: "invoice_create_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to create invoice.",
        });
      }
    },

    async getInvoices(req, res) {
      try {
        const owner = req.userId;
        const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
        const limit = Math.min(
          50,
          Math.max(1, Number.parseInt(String(req.query.limit || "10"), 10) || 10)
        );

        const rawStatus = String(req.query.status || "").trim().toLowerCase();
        const status =
          rawStatus && rawStatus !== "all" && VALID_STATUSES.has(rawStatus)
            ? rawStatus
            : null;

        const search =
          typeof req.query.search === "string"
            ? req.query.search.trim().slice(0, MAX_SEARCH_LENGTH)
            : "";

        const invoiceNumber =
          typeof req.query.invoiceNumber === "string"
            ? req.query.invoiceNumber.trim().slice(0, 64)
            : "";

        const result = await store.listInvoices(owner, {
          status,
          search,
          invoiceNumber,
          page,
          limit,
        });

        return res.status(200).json({
          success: true,
          items: result.items,
          data: result.items,
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages,
          summary: result.summary,
        });
      } catch (err) {
        logger.error(
          JSON.stringify({
            event: "invoice_list_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to load invoices.",
        });
      }
    },

    async getInvoiceById(req, res) {
      try {
        const owner = req.userId;
        const { id } = req.params;
        const invoice = await store.findInvoiceForOwner(owner, id);
        if (!invoice) {
          // Always return 404 (never 403 existence oracle) for non-owned resources (S7)
          return res.status(404).json({
            success: false,
            message: "Invoice not found.",
          });
        }
        return res.status(200).json({
          success: true,
          data: invoice,
        });
      } catch (err) {
        logger.error(
          JSON.stringify({
            event: "invoice_get_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to load invoice.",
        });
      }
    },

    async updateInvoice(req, res) {
      try {
        const owner = req.userId;
        const { id } = req.params;
        const body = req.body || {};

        const existing = await store.findInvoiceForOwner(owner, id);
        if (!existing) {
          return res.status(404).json({
            success: false,
            message: "Invoice not found.",
          });
        }

        const parsedItems =
          body.items !== undefined
            ? Array.isArray(body.items)
              ? body.items
              : parseItemField(body.items)
            : existing.items;
        const items = sanitizeItems(parsedItems);

        if (items.length === 0) {
          return res.status(400).json({
            success: false,
            message: "At least one invoice item with a description is required.",
          });
        }

        const taxPercentInput =
          body.taxPercent ?? body.defaultTaxPercent ?? existing.taxPercent ?? 0;
        const totals = computeTotals(items, taxPercentInput);

        const nextNumber =
          typeof body.invoiceNumber === "string" && body.invoiceNumber.trim()
            ? body.invoiceNumber.trim().slice(0, 64)
            : existing.invoiceNumber;

        const updates = {
          invoiceNumber: nextNumber,
          issueDate: body.issueDate ?? existing.issueDate,
          dueDate: body.dueDate ?? existing.dueDate,
          fromBusinessName: body.fromBusinessName ?? existing.fromBusinessName,
          fromEmail: body.fromEmail ?? existing.fromEmail,
          fromAddress: body.fromAddress ?? existing.fromAddress,
          fromPhone: body.fromPhone ?? existing.fromPhone,
          fromTaxId: body.fromTaxId ?? body.fromGst ?? existing.fromTaxId,
          client:
            body.client !== undefined
              ? normalizeClient(body.client)
              : existing.client,
          items,
          currency:
            body.currency !== undefined
              ? normalizeCurrency(body.currency, existing.currency)
              : existing.currency,
          status:
            body.status !== undefined
              ? normalizeStatus(body.status, existing.status)
              : existing.status,
          taxPercent: totals.taxPercent,
          subtotal: totals.subtotal,
          tax: totals.tax,
          total: totals.total,
          logoDataUrl:
            body.logoDataUrl !== undefined || body.logo !== undefined
              ? sanitizeAssetUrl(body.logoDataUrl ?? body.logo, {
                  allowDataUrl: true,
                })
              : existing.logoDataUrl,
          stampDataUrl:
            body.stampDataUrl !== undefined || body.stamp !== undefined
              ? sanitizeAssetUrl(body.stampDataUrl ?? body.stamp, {
                  allowDataUrl: true,
                })
              : existing.stampDataUrl,
          signatureDataUrl:
            body.signatureDataUrl !== undefined || body.signature !== undefined
              ? sanitizeAssetUrl(body.signatureDataUrl ?? body.signature, {
                  allowDataUrl: true,
                })
              : existing.signatureDataUrl,
          signatureName: body.signatureName ?? existing.signatureName,
          signatureTitle: body.signatureTitle ?? existing.signatureTitle,
          notes: body.notes ?? body.aiSource ?? existing.notes,
        };

        const updated = await store.updateInvoiceForOwner(
          owner,
          existing._id,
          updates
        );

        return res.status(200).json({
          success: true,
          message: "Invoice updated.",
          data: updated,
        });
      } catch (err) {
        if (err && err.code === 11000) {
          return res.status(409).json({
            success: false,
            message: "Invoice number already exists for this account.",
          });
        }
        logger.error(
          JSON.stringify({
            event: "invoice_update_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to update invoice.",
        });
      }
    },

    async deleteInvoice(req, res) {
      try {
        const owner = req.userId;
        const { id } = req.params;
        const deleted = await store.deleteInvoiceForOwner(owner, id);
        if (!deleted) {
          return res.status(404).json({
            success: false,
            message: "Invoice not found.",
          });
        }
        return res.status(200).json({
          success: true,
          message: "Invoice deleted.",
        });
      } catch (err) {
        logger.error(
          JSON.stringify({
            event: "invoice_delete_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to delete invoice.",
        });
      }
    },
  };
}
