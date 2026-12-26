import crypto from "node:crypto";
import {
  escapeRegex,
  roundMoney,
  toInvoiceListDto,
} from "../services/invoiceMath.js";
import {
  buildDemoInvoices,
  buildDemoProfile,
  buildDemoUser,
  DEMO_USER_ID,
} from "./seedData.js";

function clone(obj) {
  return obj === null || obj === undefined ? obj : structuredClone(obj);
}

function makeObjectIdHex() {
  return crypto.randomBytes(12).toString("hex");
}

function makeDuplicateKeyError(field) {
  const err = new Error(`Duplicate key error on ${field}`);
  err.code = 11000;
  err.keyPattern = { owner: 1, [field]: 1 };
  return err;
}

export class SeededMemoryStore {
  constructor() {
    this.kind = "memory";
    this.users = new Map();
    this.profiles = new Map(); // keyed by owner
    this.invoices = new Map(); // keyed by _id
    this.seedDemoTenant();
  }

  seedDemoTenant() {
    const demoUser = buildDemoUser();
    this.users.set(demoUser._id, demoUser);

    // Clear existing demo tenant invoices and profile
    for (const [id, inv] of this.invoices.entries()) {
      if (String(inv.owner) === DEMO_USER_ID) {
        this.invoices.delete(id);
      }
    }
    this.profiles.set(DEMO_USER_ID, buildDemoProfile(DEMO_USER_ID));
    for (const inv of buildDemoInvoices(DEMO_USER_ID)) {
      this.invoices.set(inv._id, inv);
    }
    return clone(demoUser);
  }

  async resetDemoData() {
    const demoUser = this.seedDemoTenant();
    return {
      user: demoUser,
      invoiceCount: Array.from(this.invoices.values()).filter(
        (i) => String(i.owner) === DEMO_USER_ID
      ).length,
    };
  }

  // Users
  async getDemoUser() {
    let u = this.users.get(DEMO_USER_ID);
    if (!u) u = this.seedDemoTenant();
    return clone(u);
  }

  async findUserByEmail(email) {
    const target = String(email || "").trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.email === target) return clone(user);
    }
    return null;
  }

  async findUserById(id) {
    const user = this.users.get(String(id));
    return user ? clone(user) : null;
  }

  async createUser({ name, email, passwordHash, isDemo = false }) {
    const normalized = String(email).trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.email === normalized) {
        throw makeDuplicateKeyError("email");
      }
    }
    const now = new Date().toISOString();
    const id = makeObjectIdHex();
    const doc = {
      _id: id,
      id,
      name,
      email: normalized,
      passwordHash,
      isDemo,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(id, doc);
    return clone(doc);
  }

  // Business profiles (strictly 1 per owner)
  async getProfileByOwner(owner) {
    const profile = this.profiles.get(String(owner));
    return profile ? clone(profile) : null;
  }

  async upsertProfileByOwner(owner, payload) {
    const key = String(owner);
    const existing = this.profiles.get(key);
    const now = new Date().toISOString();
    if (existing) {
      const updated = {
        ...existing,
        ...payload,
        owner: key,
        updatedAt: now,
      };
      this.profiles.set(key, updated);
      return { profile: clone(updated), created: false };
    }
    const id = makeObjectIdHex();
    const createdDoc = {
      _id: id,
      id,
      owner: key,
      businessName: payload.businessName,
      email: payload.email ?? "",
      address: payload.address ?? "",
      phone: payload.phone ?? "",
      taxId: payload.taxId ?? "",
      logoUrl: payload.logoUrl ?? null,
      stampUrl: payload.stampUrl ?? null,
      signatureUrl: payload.signatureUrl ?? null,
      signatureOwnerName: payload.signatureOwnerName ?? "",
      signatureOwnerTitle: payload.signatureOwnerTitle ?? "",
      defaultTaxPercent: Number(payload.defaultTaxPercent ?? 0),
      createdAt: now,
      updatedAt: now,
    };
    this.profiles.set(key, createdDoc);
    return { profile: clone(createdDoc), created: true };
  }

  async updateProfileById(owner, id, payload) {
    const key = String(owner);
    const existing = this.profiles.get(key);
    if (!existing || String(existing._id) !== String(id)) {
      return null;
    }
    const updated = {
      ...existing,
      ...payload,
      owner: key,
      updatedAt: new Date().toISOString(),
    };
    this.profiles.set(key, updated);
    return clone(updated);
  }

  // Invoices (per-tenant unique (owner, invoiceNumber))
  async invoiceNumberExistsForOwner(owner, invoiceNumber, excludeId = null) {
    const o = String(owner);
    for (const inv of this.invoices.values()) {
      if (
        String(inv.owner) === o &&
        inv.invoiceNumber === invoiceNumber &&
        (!excludeId || String(inv._id) !== String(excludeId))
      ) {
        return true;
      }
    }
    return false;
  }

  async createInvoice(owner, payload) {
    const o = String(owner);
    if (await this.invoiceNumberExistsForOwner(o, payload.invoiceNumber)) {
      throw makeDuplicateKeyError("invoiceNumber");
    }
    const now = new Date().toISOString();
    const id = makeObjectIdHex();
    const doc = {
      ...payload,
      _id: id,
      id,
      owner: o,
      createdAt: now,
      updatedAt: now,
    };
    this.invoices.set(id, doc);
    return clone(doc);
  }

  async listInvoices(owner, { status, search, invoiceNumber, page = 1, limit = 10 }) {
    const o = String(owner);
    const ownerInvoices = Array.from(this.invoices.values()).filter(
      (inv) => String(inv.owner) === o
    );

    const summary = {
      totalCount: ownerInvoices.length,
      paidCount: 0,
      unpaidCount: 0,
      overdueCount: 0,
      draftCount: 0,
      paidTotal: 0,
      unpaidTotal: 0,
      overdueTotal: 0,
      draftTotal: 0,
    };
    for (const inv of ownerInvoices) {
      const amt = Number(inv.total || 0);
      if (inv.status === "paid") {
        summary.paidCount += 1;
        summary.paidTotal = roundMoney(summary.paidTotal + amt);
      } else if (inv.status === "unpaid") {
        summary.unpaidCount += 1;
        summary.unpaidTotal = roundMoney(summary.unpaidTotal + amt);
      } else if (inv.status === "overdue") {
        summary.overdueCount += 1;
        summary.overdueTotal = roundMoney(summary.overdueTotal + amt);
      } else {
        summary.draftCount += 1;
        summary.draftTotal = roundMoney(summary.draftTotal + amt);
      }
    }

    let filtered = ownerInvoices;
    if (status && status !== "all") {
      filtered = filtered.filter((inv) => inv.status === status);
    }
    if (invoiceNumber) {
      filtered = filtered.filter((inv) => inv.invoiceNumber === invoiceNumber);
    }
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      filtered = filtered.filter(
        (inv) =>
          rx.test(inv.invoiceNumber || "") ||
          rx.test(inv.client?.name || "") ||
          rx.test(inv.client?.email || "") ||
          rx.test(inv.fromEmail || "")
      );
    }

    filtered.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const start = (safePage - 1) * limit;
    const items = filtered.slice(start, start + limit).map(toInvoiceListDto);

    return {
      items,
      page: safePage,
      limit,
      total,
      totalPages,
      summary,
    };
  }

  async findInvoiceForOwner(owner, idOrNumber) {
    const o = String(owner);
    const direct = this.invoices.get(String(idOrNumber));
    if (direct && String(direct.owner) === o) {
      return clone(direct);
    }
    for (const inv of this.invoices.values()) {
      if (String(inv.owner) === o && inv.invoiceNumber === String(idOrNumber)) {
        return clone(inv);
      }
    }
    return null;
  }

  async updateInvoiceForOwner(owner, idOrNumber, updates) {
    const existing = await this.findInvoiceForOwner(owner, idOrNumber);
    if (!existing) return null;

    if (
      updates.invoiceNumber &&
      updates.invoiceNumber !== existing.invoiceNumber &&
      (await this.invoiceNumberExistsForOwner(
        owner,
        updates.invoiceNumber,
        existing._id
      ))
    ) {
      throw makeDuplicateKeyError("invoiceNumber");
    }

    const updated = {
      ...existing,
      ...updates,
      _id: existing._id,
      id: existing._id,
      owner: existing.owner,
      updatedAt: new Date().toISOString(),
    };
    this.invoices.set(existing._id, updated);
    return clone(updated);
  }

  async deleteInvoiceForOwner(owner, idOrNumber) {
    const existing = await this.findInvoiceForOwner(owner, idOrNumber);
    if (!existing) return false;
    this.invoices.delete(existing._id);
    return true;
  }
}
