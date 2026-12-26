import { API_BASE } from "./api.js";

const CURRENCY_LOCALES = {
  GBP: "en-GB",
  USD: "en-US",
  EUR: "en-IE",
  CAD: "en-CA",
  AUD: "en-AU",
};

export function roundMoney(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function computeInvoiceTotals(items = [], taxPercentInput = 0) {
  const safe = Array.isArray(items) ? items : [];
  const rawSub = safe.reduce((sum, item) => {
    const qty = Number(item?.qty || 0);
    const price = Number(item?.unitPrice || 0);
    if (!Number.isFinite(qty) || !Number.isFinite(price)) return sum;
    return sum + qty * price;
  }, 0);
  const taxPercent = Math.min(100, Math.max(0, roundMoney(taxPercentInput)));
  const subtotal = roundMoney(rawSub);
  const tax = roundMoney((subtotal * taxPercent) / 100);
  const total = roundMoney(subtotal + tax);
  return { subtotal, taxPercent, tax, total };
}

export function formatCurrency(amount, currency = "GBP") {
  const code = CURRENCY_LOCALES[currency] ? currency : "GBP";
  const locale = CURRENCY_LOCALES[code];
  const value = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${code} ${value.toFixed(2)}`;
  }
}

export function formatDisplayDate(isoString) {
  if (!isoString) return "Not set";
  const parsed = new Date(
    isoString.length === 10 ? `${isoString}T00:00:00Z` : isoString
  );
  if (Number.isNaN(parsed.getTime())) return isoString;
  return parsed.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function resolveAssetUrl(raw) {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.toLowerCase() === "null" ||
    trimmed.toLowerCase() === "undefined" ||
    trimmed.toLowerCase().startsWith("blob:")
  ) {
    return "";
  }
  if (trimmed.startsWith("/uploads/")) {
    return `${API_BASE}${trimmed}`;
  }
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("data:image/")
  ) {
    return trimmed;
  }
  return "";
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(days = 14) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function createEmptyDraft(profile = null) {
  return {
    _id: null,
    invoiceNumber: "",
    issueDate: todayIso(),
    dueDate: addDaysIso(14),
    fromBusinessName: profile?.businessName || "",
    fromEmail: profile?.email || "",
    fromAddress: profile?.address || "",
    fromPhone: profile?.phone || "",
    fromTaxId: profile?.taxId || "",
    logoDataUrl: profile?.logoUrl || null,
    stampDataUrl: profile?.stampUrl || null,
    signatureDataUrl: profile?.signatureUrl || null,
    signatureName: profile?.signatureOwnerName || "",
    signatureTitle: profile?.signatureOwnerTitle || "",
    client: {
      name: "",
      email: "",
      address: "",
      phone: "",
    },
    items: [
      {
        id: "1",
        description: "",
        qty: 1,
        unitPrice: 0,
      },
    ],
    currency: "GBP",
    status: "draft",
    taxPercent: Number(profile?.defaultTaxPercent ?? 20),
    notes: "Payment terms: Net 14 by bank transfer.",
  };
}

export function createInitialDemoDraft(profile = null) {
  return {
    ...createEmptyDraft(profile),
    client: {
      name: "Alder & Finch Lettings Ltd",
      email: "finance@alderfinch.example",
      address: "42 Park Street, Bristol BS1 5JG, United Kingdom",
      phone: "+44 117 496 0412",
    },
    items: [
      {
        id: "1",
        description: "Monthly lead-routing retainer",
        qty: 1,
        unitPrice: 1850,
      },
      {
        id: "2",
        description: "Agent onboarding workshops",
        qty: 2,
        unitPrice: 240,
      },
      {
        id: "3",
        description: "Webhook monitoring setup",
        qty: 1,
        unitPrice: 390,
      },
    ],
    currency: "GBP",
    status: "draft",
    taxPercent: Number(profile?.defaultTaxPercent ?? 20),
    notes: "Payment terms: Net 14 by bank transfer. Generated from synthetic prompt.",
  };
}

export const SYNTHETIC_PROMPT_CHIPS = [
  {
    id: "uk-retainer",
    label: "UK agency retainer",
    prompt:
      "Invoice for Alder & Finch Lettings Ltd (finance@alderfinch.example): Monthly lead-routing retainer £1,850, 2x Agent onboarding workshops at £240 each, Webhook monitoring setup £390, 20% VAT, Net 14",
  },
  {
    id: "hvac-callout",
    label: "Emergency HVAC callout",
    prompt:
      "Bill to Northbridge Heating & Plumbing Ltd (billing@northbridge-hvac.example): Emergency evening callout £145, 2x Commercial boiler inspection at £190 each, Replacement pressure valve £78, 20% VAT, Net 7",
  },
  {
    id: "security-sprint",
    label: "Software sprint milestone",
    prompt:
      "Invoice for Carroway Property Partners DAC (ap@carroway.example): 16 hours Express security remediation at €115/hr, Automated test suite and CI audit €680, Docker deployment config €420, 0% VAT, Net 30",
  },
];
