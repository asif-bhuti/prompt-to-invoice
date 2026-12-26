import bcrypt from "bcryptjs";
import { computeTotals } from "../services/invoiceMath.js";

export const DEMO_USER_ID = "507f1f77bcf86cd799439011";
export const DEMO_USER_EMAIL = "demo@kestrelstudio.example";
export const DEMO_USER_NAME = "Hannah Brooks (Demo)";

export function buildDemoUser() {
  return {
    _id: DEMO_USER_ID,
    id: DEMO_USER_ID,
    name: DEMO_USER_NAME,
    email: DEMO_USER_EMAIL,
    passwordHash: bcrypt.hashSync("DemoModeOnly!2026", 8),
    isDemo: true,
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T09:00:00.000Z",
  };
}

export function buildDemoProfile(ownerId = DEMO_USER_ID) {
  return {
    _id: "507f1f77bcf86cd799439021",
    id: "507f1f77bcf86cd799439021",
    owner: ownerId,
    businessName: "Kestrel Studio Ltd",
    email: "accounts@kestrelstudio.example",
    address: "18 Clerkenwell Road, London EC1M 5PS, United Kingdom",
    phone: "+44 20 7946 0821",
    taxId: "GB 394 8210 44",
    logoUrl: null,
    stampUrl: null,
    signatureUrl: null,
    signatureOwnerName: "Hannah Brooks",
    signatureOwnerTitle: "Operations Director",
    defaultTaxPercent: 20,
    createdAt: "2026-12-01T09:05:00.000Z",
    updatedAt: "2026-12-01T09:05:00.000Z",
  };
}

function makeSeededInvoice(ownerId, profile, spec) {
  const totals = computeTotals(spec.items, spec.taxPercent);
  return {
    _id: spec.id,
    id: spec.id,
    owner: ownerId,
    invoiceNumber: spec.invoiceNumber,
    issueDate: spec.issueDate,
    dueDate: spec.dueDate,
    fromBusinessName: profile.businessName,
    fromEmail: profile.email,
    fromAddress: profile.address,
    fromPhone: profile.phone,
    fromTaxId: profile.taxId,
    client: spec.client,
    items: spec.items,
    currency: spec.currency,
    status: spec.status,
    logoDataUrl: null,
    stampDataUrl: null,
    signatureDataUrl: null,
    signatureName: profile.signatureOwnerName,
    signatureTitle: profile.signatureOwnerTitle,
    notes: spec.notes,
    taxPercent: totals.taxPercent,
    subtotal: totals.subtotal,
    tax: totals.tax,
    total: totals.total,
    createdAt: spec.createdAt,
    updatedAt: spec.createdAt,
  };
}

export function buildDemoInvoices(ownerId = DEMO_USER_ID) {
  const profile = buildDemoProfile(ownerId);
  const raw = [
    {
      id: "507f1f77bcf86cd799439101",
      invoiceNumber: "INV-2026-1042",
      issueDate: "2026-12-22",
      dueDate: "2027-01-05",
      currency: "GBP",
      status: "unpaid",
      taxPercent: 20,
      client: {
        name: "Alder & Finch Lettings Ltd",
        email: "finance@alderfinch.example",
        address: "42 Park Street, Bristol BS1 5JG, United Kingdom",
        phone: "+44 117 496 0412",
      },
      items: [
        { id: "1", description: "Lead routing workflow audit and remediation", qty: 1, unitPrice: 1450 },
        { id: "2", description: "Webhook retry hardening and test harness", qty: 8, unitPrice: 115 },
        { id: "3", description: "Operator handover guide and runbook", qty: 1, unitPrice: 380 },
      ],
      notes: "Payment terms: Net 14 by BACS transfer. Please quote invoice number.",
      createdAt: "2026-12-22T11:30:00.000Z",
    },
    {
      id: "507f1f77bcf86cd799439102",
      invoiceNumber: "INV-2026-1041",
      issueDate: "2026-12-18",
      dueDate: "2027-01-01",
      currency: "GBP",
      status: "paid",
      taxPercent: 20,
      client: {
        name: "Northbridge Heating & Plumbing Ltd",
        email: "billing@northbridge-hvac.example",
        address: "9 Station Parade, Leeds LS1 4DY, United Kingdom",
        phone: "+44 113 496 0289",
      },
      items: [
        { id: "1", description: "Emergency dispatch triage automation", qty: 1, unitPrice: 1800 },
        { id: "2", description: "SMS job confirmation templates", qty: 3, unitPrice: 160 },
      ],
      notes: "Settled in full on 2026-12-20. Thank you.",
      createdAt: "2026-12-18T14:15:00.000Z",
    },
    {
      id: "507f1f77bcf86cd799439103",
      invoiceNumber: "INV-2026-1040",
      issueDate: "2026-11-28",
      dueDate: "2026-12-12",
      currency: "GBP",
      status: "overdue",
      taxPercent: 20,
      client: {
        name: "Carroway Property Partners Ltd",
        email: "ap@carroway.example",
        address: "14 Castle Street, Cardiff CF10 1BS, United Kingdom",
        phone: "+44 29 2018 0190",
      },
      items: [
        { id: "1", description: "Monthly client portal maintenance retainer", qty: 1, unitPrice: 2200 },
        { id: "2", description: "Database index tuning and query audit", qty: 6, unitPrice: 125 },
      ],
      notes: "Payment overdue. Original terms: Net 14 by BACS transfer.",
      createdAt: "2026-11-28T10:00:00.000Z",
    },
    {
      id: "507f1f77bcf86cd799439104",
      invoiceNumber: "INV-2026-1039",
      issueDate: "2026-12-12",
      dueDate: "2026-12-26",
      currency: "GBP",
      status: "paid",
      taxPercent: 20,
      client: {
        name: "Bramwell Commercial Advisory",
        email: "invoices@bramwell-advisory.example",
        address: "77 Deansgate, Manchester M3 2BW, United Kingdom",
        phone: "+44 161 496 0714",
      },
      items: [
        { id: "1", description: "Security dependency remediation sprint", qty: 1, unitPrice: 1950 },
        { id: "2", description: "Automated Playwright verification suite", qty: 1, unitPrice: 640 },
      ],
      notes: "Paid via Faster Payments on 2026-12-16.",
      createdAt: "2026-12-12T16:40:00.000Z",
    },
    {
      id: "507f1f77bcf86cd799439105",
      invoiceNumber: "INV-2026-1038",
      issueDate: "2026-12-24",
      dueDate: "2027-01-07",
      currency: "GBP",
      status: "draft",
      taxPercent: 20,
      client: {
        name: "Harbourline Freight Systems Ltd",
        email: "payables@harbourline.example",
        address: "210 Quay Street, Southampton SO14 2AQ, United Kingdom",
        phone: "+44 23 8000 0148",
      },
      items: [
        { id: "1", description: "API rate-limiting and auth middleware upgrade", qty: 12, unitPrice: 135 },
        { id: "2", description: "Container packaging and deployment config", qty: 1, unitPrice: 520 },
      ],
      notes: "Draft pending scope sign-off. Standard UK VAT applies.",
      createdAt: "2026-12-24T08:50:00.000Z",
    },
    {
      id: "507f1f77bcf86cd799439106",
      invoiceNumber: "INV-2026-1037",
      issueDate: "2026-12-04",
      dueDate: "2026-12-18",
      currency: "GBP",
      status: "paid",
      taxPercent: 20,
      client: {
        name: "Thornfield Residential Management",
        email: "accounts@thornfield-rm.example",
        address: "31 Queen Street, Edinburgh EH2 1JX, United Kingdom",
        phone: "+44 131 496 0523",
      },
      items: [
        { id: "1", description: "Tenancy renewal reminder workflow", qty: 1, unitPrice: 1100 },
        { id: "2", description: "Staff onboarding walkthrough", qty: 2, unitPrice: 175 },
      ],
      notes: "Settled in full on 2026-12-11.",
      createdAt: "2026-12-04T09:20:00.000Z",
    },
  ];

  return raw.map((spec) => makeSeededInvoice(ownerId, profile, spec));
}
