import mongoose from "mongoose";

const ItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    description: { type: String, required: true, trim: true, maxlength: 240 },
    qty: { type: Number, required: true, min: 0.01, default: 1 },
    unitPrice: { type: Number, required: true, min: 0, default: 0 },
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    owner: { type: String, required: true, index: true },
    invoiceNumber: { type: String, required: true, trim: true, maxlength: 64 },
    issueDate: { type: String, required: true },
    dueDate: { type: String, default: "" },

    fromBusinessName: { type: String, default: "", trim: true },
    fromEmail: { type: String, default: "", trim: true },
    fromAddress: { type: String, default: "", trim: true },
    fromPhone: { type: String, default: "", trim: true },
    fromTaxId: { type: String, default: "", trim: true },

    client: {
      name: { type: String, default: "", trim: true },
      email: { type: String, default: "", trim: true },
      address: { type: String, default: "", trim: true },
      phone: { type: String, default: "", trim: true },
    },

    items: { type: [ItemSchema], default: [] },

    currency: { type: String, default: "GBP", trim: true, maxlength: 6 },
    status: {
      type: String,
      enum: ["draft", "unpaid", "paid", "overdue"],
      default: "draft",
    },

    logoDataUrl: { type: String, default: null },
    stampDataUrl: { type: String, default: null },
    signatureDataUrl: { type: String, default: null },
    signatureName: { type: String, default: "", trim: true },
    signatureTitle: { type: String, default: "", trim: true },

    notes: { type: String, default: "", trim: true, maxlength: 2000 },
    taxPercent: { type: Number, default: 0, min: 0, max: 100 },
    subtotal: { type: Number, default: 0 },
    tax: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Per-tenant unique invoice number and indexed query paths
invoiceSchema.index({ owner: 1, invoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ owner: 1, createdAt: -1 });
invoiceSchema.index({ owner: 1, status: 1, createdAt: -1 });

const Invoice =
  mongoose.models.Invoice || mongoose.model("Invoice", invoiceSchema);
export default Invoice;
