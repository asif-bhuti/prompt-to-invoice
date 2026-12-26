import { GoogleGenAI } from "@google/genai";
import {
  clampTaxPercent,
  computeTotals,
  normalizeClient,
  normalizeCurrency,
  roundMoney,
  sanitizeItems,
} from "./invoiceMath.js";

const MODEL_CANDIDATES = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];

function isoDateOffset(daysFromToday = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

function detectCurrency(text) {
  if (/£|\bGBP\b|pounds?/i.test(text)) return "GBP";
  if (/€|\bEUR\b|euros?/i.test(text)) return "EUR";
  if (/\$|\bUSD\b|dollars?/i.test(text)) return "USD";
  return "GBP";
}

function detectTaxPercent(text) {
  if (/\b(?:no|zero|0%)\s*(?:vat|tax)\b/i.test(text)) return 0;
  const before = text.match(/(\d+(?:\.\d+)?)\s*%\s*(?:vat|sales\s*tax|tax)/i);
  if (before) return clampTaxPercent(before[1]);
  const after = text.match(
    /(?:vat|sales\s*tax|tax)\s*(?:at|of|:)?\s*(\d+(?:\.\d+)?)\s*%/i
  );
  if (after) return clampTaxPercent(after[1]);
  return 0;
}

function detectDueDate(text, issueDate) {
  const explicit = text.match(
    /due(?:\s+date|\s+on|\s+by)?\s*[:\-]?\s*(\d{4}-\d{2}-\d{2})/i
  );
  if (explicit) return explicit[1];

  const netMatch = text.match(
    /\b(?:net|due\s+in|within)\s*(\d{1,3})\s*(?:days?)?\b/i
  );
  if (netMatch) {
    const days = Math.min(365, Math.max(1, Number.parseInt(netMatch[1], 10)));
    return isoDateOffset(days);
  }
  const base = new Date(`${issueDate}T00:00:00Z`);
  if (!Number.isNaN(base.getTime())) {
    base.setUTCDate(base.getUTCDate() + 14);
    return base.toISOString().slice(0, 10);
  }
  return isoDateOffset(14);
}

function detectClient(text) {
  const emailMatch = text.match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
  );
  const email = emailMatch ? emailMatch[0].trim() : "";

  const phoneMatch = text.match(/(?:\+?\d[\d\s()-]{8,18}\d)/);
  const phone = phoneMatch ? phoneMatch[0].trim() : "";

  const addrMatch = text.match(
    /(?:address|located at)\s*[:\-]?\s*([0-9]+[^,\n;]+(?:,[^,\n;]+){0,2})/i
  );
  const address = addrMatch ? addrMatch[1].trim() : "";

  let name = "";
  const patterns = [
    /(?:bill\s+to|invoice\s+(?:for|to)|client|customer)\s*[:\-]?\s*([A-Z][A-Za-z0-9&'., -]{1,70}?)(?=\s*(?:\(|:|\n|;|\bfor\b|\bwith\b|\bregarding\b|\bdue\b|\bnet\b|\bvat\b|\btax\b|\b[a-z0-9._%+-]+@|$))/i,
    /^([A-Z][A-Za-z0-9&'. -]{2,60}?)\s*(?:\(|:|\n)/,
  ];
  for (const rx of patterns) {
    const m = text.match(rx);
    if (m && m[1]) {
      const candidate = m[1].trim().replace(/[.,;:\s]+$/, "");
      if (
        candidate.length >= 2 &&
        !/^(invoice|bill|create|draft|generate)$/i.test(candidate)
      ) {
        name = candidate;
        break;
      }
    }
  }
  if (!name && email) {
    const domain = email.split("@")[1]?.split(".")[0] || "";
    if (domain && domain.length > 2) {
      name = domain.charAt(0).toUpperCase() + domain.slice(1) + " Ltd";
    }
  }

  return normalizeClient({
    name: name || "Client Account",
    email,
    address,
    phone,
  });
}

function parseMoneyNumber(raw) {
  const cleaned = String(raw || "").replace(/,/g, "");
  const val = Number.parseFloat(cleaned);
  return Number.isFinite(val) && val >= 0 ? roundMoney(val) : 0;
}

function parseLineItems(text) {
  const stripped = text
    .replace(/\([^)]*@[^)]*\)/g, " ")
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, " ")
    .replace(/\b(?:net|due\s+in|within)\s*\d{1,3}\s*(?:days?)?\b/gi, " ")
    .replace(/due(?:\s+date|\s+on|\s+by)?\s*[:\-]?\s*\d{4}-\d{2}-\d{2}/gi, " ")
    .replace(
      /\b(?:plus|add|with|include)?\s*\d+(?:\.\d+)?\s*%\s*(?:vat|sales\s*tax|tax)\b/gi,
      " "
    )
    .replace(
      /\b(?:vat|sales\s*tax|tax)\s*(?:at|of|:)?\s*\d+(?:\.\d+)?\s*%\b/gi,
      " "
    );

  // Strip leading "Invoice for <Client>:" or "Bill to <Client>:" prefix
  const bodyPart = stripped.replace(
    /^(?:create|draft|generate|make|build)?\s*(?:an?\s+)?(?:invoice|bill)\s+(?:for|to)\s+[^:\n;]+(?::|\n|;|\s+for\s+)/i,
    ""
  );

  // Split on newlines, semicolons, bullets, or clause commas (preserving 1,850 thousands commas)
  const rawSegments = bodyPart
    .split(/\n|;|•|,(?!\d{3}(?:\b|\.\d))/)
    .map((s) => s.trim().replace(/^[-*]\s*/, "").replace(/[,;.\s]+$/, ""))
    .filter((s) => s.length > 2);

  const items = [];

  for (const seg of rawSegments) {
    // Pattern 1: "<qty> <unit?> <desc> at/@ <currency><price> [/hr|each]"
    const qtyRateMatch = seg.match(
      /^(?:qty\s*)?(\d+(?:\.\d+)?)\s*(?:x|×|hours?|hrs?|days?|units?|sessions?|visits?)?\s+(.+?)\s+(?:at|@)\s*[£$€]?\s*([\d,]+(?:\.\d{1,2})?)(?:\s*(?:\/?\s*(?:hr|hour|day|unit|each|session|month)))?$/i
    );
    if (qtyRateMatch) {
      const qty = Number.parseFloat(qtyRateMatch[1]);
      const desc = qtyRateMatch[2].trim().replace(/[:,-]+$/, "");
      const unitPrice = parseMoneyNumber(qtyRateMatch[3]);
      if (desc && unitPrice > 0) {
        items.push({
          id: String(items.length + 1),
          description: desc,
          qty,
          unitPrice,
        });
        continue;
      }
    }

    // Pattern 2: "<desc> (<qty>x <currency><price>)"
    const trailingQtyMatch = seg.match(
      /^(.+?)\s*(?:\(|:|at|@)?\s*(\d+(?:\.\d+)?)\s*(?:x|×|hours?|hrs?|days?|sessions?)\s*(?:at|@)?\s*[£$€]\s*([\d,]+(?:\.\d{1,2})?)\)?$/i
    );
    if (trailingQtyMatch) {
      const desc = trailingQtyMatch[1].trim().replace(/[:,-]+$/, "");
      const qty = Number.parseFloat(trailingQtyMatch[2]);
      const unitPrice = parseMoneyNumber(trailingQtyMatch[3]);
      if (desc && unitPrice > 0) {
        items.push({
          id: String(items.length + 1),
          description: desc,
          qty,
          unitPrice,
        });
        continue;
      }
    }

    // Pattern 3: "<desc> <currency><amount>"
    const flatMatch = seg.match(
      /^(.+?)\s*(?:for|:|at|@)?\s*[£$€]\s*([\d,]+(?:\.\d{1,2})?)(?:\s*(?:each|flat|total|fixed|\/month|per\s+month))?$/i
    );
    if (flatMatch) {
      let desc = flatMatch[1]
        .trim()
        .replace(/^(?:for|including|with)\s+/i, "")
        .replace(/[:,-]+$/, "");
      const unitPrice = parseMoneyNumber(flatMatch[2]);
      let qty = 1;
      const leadQty = desc.match(/^(\d+(?:\.\d+)?)\s*(?:x|×)\s+(.+)$/i);
      if (leadQty) {
        qty = Number.parseFloat(leadQty[1]);
        desc = leadQty[2].trim();
      }
      if (desc && unitPrice > 0) {
        items.push({
          id: String(items.length + 1),
          description: desc,
          qty,
          unitPrice,
        });
        continue;
      }
    }

    // Pattern 4: "<desc> <amount> GBP/USD/EUR"
    const codeMatch = seg.match(
      /^(.+?)\s*(?:for|:|at|@)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:GBP|USD|EUR)\b/i
    );
    if (codeMatch) {
      const desc = codeMatch[1].trim().replace(/[:,-]+$/, "");
      const unitPrice = parseMoneyNumber(codeMatch[2]);
      if (desc && unitPrice > 0) {
        items.push({
          id: String(items.length + 1),
          description: desc,
          qty: 1,
          unitPrice,
        });
      }
    }
  }

  if (items.length === 0) {
    const anyAmount = text.match(/[£$€]\s*([\d,]+(?:\.\d{1,2})?)/);
    const fallbackPrice = anyAmount ? parseMoneyNumber(anyAmount[1]) : 500;
    const summaryDesc =
      text.replace(/\s+/g, " ").trim().slice(0, 120) || "Consulting services";
    items.push({
      id: "1",
      description: summaryDesc,
      qty: 1,
      unitPrice: fallbackPrice,
    });
  }

  return sanitizeItems(items);
}

export function parseInvoicePromptDeterministically(promptText, profile = null) {
  const cleanPrompt = String(promptText || "").trim();
  const issueDate = isoDateOffset(0);
  const dueDate = detectDueDate(cleanPrompt, issueDate);
  const currency = detectCurrency(cleanPrompt);
  const explicitTax = detectTaxPercent(cleanPrompt);
  const hasExplicitZeroTax = /\b(?:no|zero|0%)\s*(?:vat|tax)\b/i.test(
    cleanPrompt
  );
  const taxPercent =
    explicitTax > 0 || hasExplicitZeroTax
      ? explicitTax
      : clampTaxPercent(profile?.defaultTaxPercent ?? 0);

  const client = detectClient(cleanPrompt);
  const items = parseLineItems(cleanPrompt);
  const totals = computeTotals(items, taxPercent);

  const netMatch = cleanPrompt.match(
    /\b(net\s*\d{1,3}|due\s+in\s+\d{1,3}\s+days?)\b/i
  );
  const notes = netMatch
    ? `Payment terms: ${netMatch[1]}. Generated from natural-language prompt in local deterministic mode.`
    : "Payment due by the listed due date. Generated from natural-language prompt in local deterministic mode.";

  return {
    issueDate,
    dueDate,
    fromBusinessName: profile?.businessName || "",
    fromEmail: profile?.email || "",
    fromAddress: profile?.address || "",
    fromPhone: profile?.phone || "",
    fromTaxId: profile?.taxId || "",
    client,
    items,
    currency: normalizeCurrency(currency),
    taxPercent: totals.taxPercent,
    subtotal: totals.subtotal,
    tax: totals.tax,
    total: totals.total,
    status: "draft",
    notes,
  };
}

function buildGeminiPrompt(promptText) {
  const schema = {
    issueDate: isoDateOffset(0),
    dueDate: isoDateOffset(14),
    currency: "GBP",
    client: { name: "", email: "", address: "", phone: "" },
    items: [{ id: "1", description: "", qty: 1, unitPrice: 0 }],
    taxPercent: 0,
    notes: "",
  };
  return [
    "Return valid JSON only matching this schema. No markdown fences or explanations.",
    "Do not include an invoiceNumber field.",
    "Dates must be YYYY-MM-DD. qty, unitPrice, taxPercent must be numbers.",
    `Schema: ${JSON.stringify(schema)}`,
    `Input: ${promptText}`,
  ].join("\n");
}

function extractJsonObject(text) {
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first === -1 || last === -1 || last <= first) return null;
  return text.slice(first, last + 1);
}

export async function generateInvoiceDraft(
  promptText,
  { config, profile = null, logger = console }
) {
  const cleanPrompt = String(promptText || "").trim();
  if (!cleanPrompt) {
    const err = new Error("Prompt text is required.");
    err.statusCode = 400;
    throw err;
  }

  if (config.enableLiveGemini && config.geminiApiKey) {
    const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
    const fullPrompt = buildGeminiPrompt(cleanPrompt);

    for (const modelName of MODEL_CANDIDATES) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: fullPrompt,
        });
        const text =
          typeof response?.text === "string" ? response.text.trim() : "";
        const jsonText = extractJsonObject(text);
        if (!jsonText) continue;
        const parsed = JSON.parse(jsonText);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          delete parsed.invoiceNumber;
          const items = sanitizeItems(parsed.items);
          if (items.length === 0) continue;
          const totals = computeTotals(
            items,
            parsed.taxPercent ?? profile?.defaultTaxPercent ?? 0
          );
          return {
            mode: "live-gemini",
            model: modelName,
            data: {
              issueDate: parsed.issueDate || isoDateOffset(0),
              dueDate: parsed.dueDate || isoDateOffset(14),
              fromBusinessName: profile?.businessName || "",
              fromEmail: profile?.email || "",
              fromAddress: profile?.address || "",
              fromPhone: profile?.phone || "",
              fromTaxId: profile?.taxId || "",
              client: normalizeClient(parsed.client),
              items,
              currency: normalizeCurrency(parsed.currency),
              taxPercent: totals.taxPercent,
              subtotal: totals.subtotal,
              tax: totals.tax,
              total: totals.total,
              status: "draft",
              notes: String(parsed.notes || "").trim().slice(0, 1000),
            },
          };
        }
      } catch (err) {
        // Log internally only; never expose provider details to clients (S2/S8)
        logger.warn(
          JSON.stringify({
            event: "gemini_model_failed",
            model: modelName,
            message: err?.message || "Provider request failed",
          })
        );
      }
    }
  }

  const data = parseInvoicePromptDeterministically(cleanPrompt, profile);
  return {
    mode: "deterministic-sandbox",
    model: "deterministic-invoice-parser-v2",
    data,
  };
}
