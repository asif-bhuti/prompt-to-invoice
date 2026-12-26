import mongoose from "mongoose";

const businessProfileSchema = new mongoose.Schema(
  {
    owner: { type: String, required: true, unique: true, index: true },
    businessName: { type: String, required: true, trim: true, maxlength: 160 },
    email: { type: String, default: "", trim: true, lowercase: true, maxlength: 254 },
    address: { type: String, default: "", trim: true, maxlength: 400 },
    phone: { type: String, default: "", trim: true, maxlength: 60 },
    taxId: { type: String, default: "", trim: true, maxlength: 80 },

    logoUrl: { type: String, default: null },
    stampUrl: { type: String, default: null },
    signatureUrl: { type: String, default: null },

    signatureOwnerName: { type: String, default: "", trim: true, maxlength: 120 },
    signatureOwnerTitle: { type: String, default: "", trim: true, maxlength: 120 },
    defaultTaxPercent: { type: Number, default: 0, min: 0, max: 100 },
  },
  { timestamps: true }
);

const BusinessProfile =
  mongoose.models.BusinessProfile ||
  mongoose.model("BusinessProfile", businessProfileSchema);

export default BusinessProfile;
