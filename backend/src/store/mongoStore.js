import mongoose from "mongoose";
import User from "../models/userModel.js";
import Invoice from "../models/invoiceModel.js";
import BusinessProfile from "../models/businessProfileModel.js";
import {
  escapeRegex,
  isValidObjectIdHex,
  roundMoney,
  toInvoiceListDto,
} from "../services/invoiceMath.js";
import {
  buildDemoInvoices,
  buildDemoProfile,
  buildDemoUser,
  DEMO_USER_EMAIL,
} from "./seedData.js";

function normalizeDoc(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return { ...plain, _id: String(plain._id), id: String(plain._id) };
}

export class MongoStore {
  constructor() {
    this.kind = "mongodb";
  }

  async getDemoUser() {
    let user = await User.findOne({ email: DEMO_USER_EMAIL }).lean();
    if (!user) {
      const seed = buildDemoUser();
      const created = await User.create({
        name: seed.name,
        email: seed.email,
        passwordHash: seed.passwordHash,
        isDemo: true,
      });
      user = created.toObject();
      await this.seedForOwner(String(user._id));
    }
    return normalizeDoc(user);
  }

  async seedForOwner(ownerId) {
    const profileSeed = buildDemoProfile(ownerId);
    const { _id: _pId, id: _pId2, ...profileFields } = profileSeed;
    await BusinessProfile.findOneAndUpdate(
      { owner: ownerId },
      { $set: { ...profileFields, owner: ownerId } },
      { upsert: true, new: true }
    );
    await Invoice.deleteMany({ owner: ownerId });
    const invoiceSeeds = buildDemoInvoices(ownerId).map(
      ({ _id: _iId, id: _iId2, ...fields }) => ({ ...fields, owner: ownerId })
    );
    await Invoice.insertMany(invoiceSeeds);
    return invoiceSeeds.length;
  }

  async resetDemoData() {
    const user = await this.getDemoUser();
    const invoiceCount = await this.seedForOwner(String(user._id));
    return { user, invoiceCount };
  }

  async findUserByEmail(email) {
    const doc = await User.findOne({ email: String(email).trim().toLowerCase() }).lean();
    return normalizeDoc(doc);
  }

  async findUserById(id) {
    if (!isValidObjectIdHex(String(id))) return null;
    const doc = await User.findById(id).lean();
    return normalizeDoc(doc);
  }

  async createUser({ name, email, passwordHash, isDemo = false }) {
    const doc = await User.create({
      name,
      email: String(email).trim().toLowerCase(),
      passwordHash,
      isDemo,
    });
    return normalizeDoc(doc);
  }

  async getProfileByOwner(owner) {
    const doc = await BusinessProfile.findOne({ owner: String(owner) }).lean();
    return normalizeDoc(doc);
  }

  async upsertProfileByOwner(owner, payload) {
    const key = String(owner);
    const existing = await BusinessProfile.findOne({ owner: key }).lean();
    const doc = await BusinessProfile.findOneAndUpdate(
      { owner: key },
      { $set: { ...payload, owner: key } },
      { upsert: true, new: true, runValidators: true }
    ).lean();
    return { profile: normalizeDoc(doc), created: !existing };
  }

  async updateProfileById(owner, id, payload) {
    if (!isValidObjectIdHex(String(id))) return null;
    const doc = await BusinessProfile.findOneAndUpdate(
      { _id: id, owner: String(owner) },
      { $set: payload },
      { new: true, runValidators: true }
    ).lean();
    return normalizeDoc(doc);
  }

  async invoiceNumberExistsForOwner(owner, invoiceNumber, excludeId = null) {
    const query = { owner: String(owner), invoiceNumber };
    if (excludeId && isValidObjectIdHex(String(excludeId))) {
      query._id = { $ne: excludeId };
    }
    const hit = await Invoice.exists(query);
    return Boolean(hit);
  }

  async createInvoice(owner, payload) {
    const doc = await Invoice.create({ ...payload, owner: String(owner) });
    return normalizeDoc(doc);
  }

  async listInvoices(owner, { status, search, invoiceNumber, page = 1, limit = 10 }) {
    const ownerKey = String(owner);
    const q = { owner: ownerKey };
    if (status && status !== "all") q.status = status;
    if (invoiceNumber) q.invoiceNumber = invoiceNumber;
    if (search) {
      const safe = escapeRegex(search);
      const rx = new RegExp(safe, "i");
      q.$or = [
        { invoiceNumber: rx },
        { "client.name": rx },
        { "client.email": rx },
        { fromEmail: rx },
      ];
    }

    const [total, rawSummary] = await Promise.all([
      Invoice.countDocuments(q),
      Invoice.aggregate([
        { $match: { owner: ownerKey } },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            sum: { $sum: "$total" },
          },
        },
      ]),
    ]);

    const summary = {
      totalCount: 0,
      paidCount: 0,
      unpaidCount: 0,
      overdueCount: 0,
      draftCount: 0,
      paidTotal: 0,
      unpaidTotal: 0,
      overdueTotal: 0,
      draftTotal: 0,
    };
    for (const row of rawSummary) {
      summary.totalCount += row.count;
      const amt = roundMoney(row.sum);
      if (row._id === "paid") {
        summary.paidCount = row.count;
        summary.paidTotal = amt;
      } else if (row._id === "unpaid") {
        summary.unpaidCount = row.count;
        summary.unpaidTotal = amt;
      } else if (row._id === "overdue") {
        summary.overdueCount = row.count;
        summary.overdueTotal = amt;
      } else {
        summary.draftCount += row.count;
        summary.draftTotal = roundMoney(summary.draftTotal + amt);
      }
    }

    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const docs = await Invoice.find(q)
      .select("-logoDataUrl -stampDataUrl -signatureDataUrl")
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * limit)
      .limit(limit)
      .lean();

    return {
      items: docs.map(toInvoiceListDto),
      page: safePage,
      limit,
      total,
      totalPages,
      summary,
    };
  }

  async findInvoiceForOwner(owner, idOrNumber) {
    const query = isValidObjectIdHex(String(idOrNumber))
      ? { _id: idOrNumber, owner: String(owner) }
      : { invoiceNumber: String(idOrNumber), owner: String(owner) };
    const doc = await Invoice.findOne(query).lean();
    return normalizeDoc(doc);
  }

  async updateInvoiceForOwner(owner, idOrNumber, updates) {
    const query = isValidObjectIdHex(String(idOrNumber))
      ? { _id: idOrNumber, owner: String(owner) }
      : { invoiceNumber: String(idOrNumber), owner: String(owner) };
    const doc = await Invoice.findOneAndUpdate(
      query,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();
    return normalizeDoc(doc);
  }

  async deleteInvoiceForOwner(owner, idOrNumber) {
    const query = isValidObjectIdHex(String(idOrNumber))
      ? { _id: idOrNumber, owner: String(owner) }
      : { invoiceNumber: String(idOrNumber), owner: String(owner) };
    const res = await Invoice.deleteOne(query);
    return res.deletedCount > 0;
  }
}

export function isMongoConnected() {
  return mongoose.connection.readyState === 1;
}
