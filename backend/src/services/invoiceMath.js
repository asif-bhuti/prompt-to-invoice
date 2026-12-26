export const VALID_STATUSES = new Set(["draft", "unpaid", "paid", "overdue"]);
export const VALID_CURRENCIES = new Set(["GBP", "USD", "EUR", "CAD", "AUD"]);
export const MAX_SEARCH_LENGTH = 100;
export const MAX_INLINE_DATA_URL_BYTES = 250 * 1024;

export function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function clampTaxPercent(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  if (num > 100) return 100;
  return roundMoney(num);
}

export function computeTotals(items = [], taxPercentInput = 0) {
  const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
  const rawSubtotal = safeItems.reduce((sum, item) => {
    const qty = Number(item.qty);
    const unitPrice = Number(item.unitPrice);
    if (!Number.isFinite(qty) || !Number.isFinite(unitPrice)) return sum;
    return sum + qty * unitPrice;
  }, 0);
  const taxPercent = clampTaxPercent(taxPercentInput);
  const subtotal = roundMoney(rawSubtotal);
  const tax = roundMoney((subtotal * taxPercent) / 100);
  const total = roundMoney(subtotal + tax);
  return { subtotal, taxPercent, tax, total };
}

export function parseItemField(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function sanitizeItems(rawItems) {
  const items = Array.isArray(rawItems) ? rawItems : [];
  return items
    .map((item, idx) => {
      const description =
        typeof item?.description === "string"
          ? item.description.trim().slice(0, 240)
          : "";
      const qtyRaw = Number(item?.qty ?? 1);
      const unitRaw = Number(item?.unitPrice ?? 0);
      return {
        id: item?.id ? String(item.id).slice(0, 48) : String(idx + 1),
        description,
        qty:
          Number.isFinite(qtyRaw) && qtyRaw > 0 ? roundMoney(qtyRaw) : 1,
        unitPrice:
          Number.isFinite(unitRaw) && unitRaw >= 0 ? roundMoney(unitRaw) : 0,
      };
    })
    .filter((item) => item.description.length > 0);
}

export function normalizeClient(clientValue) {
  if (typeof clientValue === "string" && clientValue.trim()) {
    return {
      name: clientValue.trim().slice(0, 160),
      email: "",
      address: "",
      phone: "",
    };
  }
  if (clientValue && typeof clientValue === "object") {
    return {
      name: String(clientValue.name || "").trim().slice(0, 160),
      email: String(clientValue.email || "").trim().slice(0, 254),
      address: String(clientValue.address || "").trim().slice(0, 400),
      phone: String(clientValue.phone || "").trim().slice(0, 60),
    };
  }
  return { name: "", email: "", address: "", phone: "" };
}

export function escapeRegex(raw, maxLen = MAX_SEARCH_LENGTH) {
  const text = String(raw || "").trim().slice(0, maxLen);
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function sanitizeAssetUrl(
  val,
  { allowDataUrl = false, maxDataUrlBytes = MAX_INLINE_DATA_URL_BYTES } = {}
) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s || s.toLowerCase() === "null" || s.toLowerCase() === "undefined") {
    return null;
  }
  const lower = s.toLowerCase();
  if (
    lower.startsWith("blob:") ||
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:")
  ) {
    return null;
  }
  if (s.startsWith("/uploads/")) {
    const cleanName = s.slice("/uploads/".length);
    if (/^[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp)$/i.test(cleanName)) {
      return `/uploads/${cleanName}`;
    }
    return null;
  }
  if (lower.startsWith("https://") || lower.startsWith("http://")) {
    try {
      const parsed = new URL(s);
      if (parsed.pathname.startsWith("/uploads/")) {
        const cleanName = parsed.pathname.slice("/uploads/".length);
        if (/^[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp)$/i.test(cleanName)) {
          return `/uploads/${cleanName}`;
        }
      }
      return s.slice(0, 500);
    } catch {
      return null;
    }
  }
  if (allowDataUrl && lower.startsWith("data:image/")) {
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=\s]+$/i.test(s)) {
      return null;
    }
    if (Buffer.byteLength(s, "utf8") > maxDataUrlBytes) {
      return null;
    }
    return s;
  }
  return null;
}

export function normalizeStatus(raw, fallback = "draft") {
  const s = String(raw || "").trim().toLowerCase();
  return VALID_STATUSES.has(s) ? s : fallback;
}

export function normalizeCurrency(raw, fallback = "GBP") {
  const s = String(raw || "").trim().toUpperCase();
  return VALID_CURRENCIES.has(s) ? s : fallback;
}

export function toInvoiceListDto(inv) {
  return {
    _id: String(inv._id || inv.id),
    id: String(inv._id || inv.id),
    invoiceNumber: inv.invoiceNumber,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate || "",
    fromBusinessName: inv.fromBusinessName || "",
    fromEmail: inv.fromEmail || "",
    client: inv.client || { name: "", email: "", address: "", phone: "" },
    currency: inv.currency || "GBP",
    status: inv.status || "draft",
    taxPercent: Number(inv.taxPercent || 0),
    subtotal: Number(inv.subtotal || 0),
    tax: Number(inv.tax || 0),
    total: Number(inv.total || 0),
    itemCount: Array.isArray(inv.items) ? inv.items.length : 0,
    notes: inv.notes || "",
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
  };
}

export function isValidObjectIdHex(val) {
  return typeof val === "string" && /^[0-9a-fA-F]{24}$/.test(val);
}

export function isValidEmail(val) {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}
