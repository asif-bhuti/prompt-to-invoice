import {
  clampTaxPercent,
  isValidObjectIdHex,
  sanitizeAssetUrl,
} from "../services/invoiceMath.js";

function buildProfilePayload(body, uploadedUrls, existing = null) {
  const payload = {};

  if (body.businessName !== undefined) {
    payload.businessName = String(body.businessName).trim().slice(0, 160);
  } else if (existing) {
    payload.businessName = existing.businessName;
  }

  if (body.email !== undefined) {
    payload.email = String(body.email).trim().toLowerCase().slice(0, 254);
  } else if (!existing) {
    payload.email = "";
  }

  if (body.address !== undefined) {
    payload.address = String(body.address).trim().slice(0, 400);
  } else if (!existing) {
    payload.address = "";
  }

  if (body.phone !== undefined) {
    payload.phone = String(body.phone).trim().slice(0, 60);
  } else if (!existing) {
    payload.phone = "";
  }

  if (body.taxId !== undefined || body.gst !== undefined) {
    payload.taxId = String(body.taxId ?? body.gst ?? "").trim().slice(0, 80);
  } else if (!existing) {
    payload.taxId = "";
  }

  // Uploaded files take precedence; text fields reject blob: and "null" strings (F1/F6)
  if (uploadedUrls.logoUrl) {
    payload.logoUrl = uploadedUrls.logoUrl;
  } else if (body.logoUrl !== undefined) {
    payload.logoUrl = sanitizeAssetUrl(body.logoUrl);
  } else if (!existing) {
    payload.logoUrl = null;
  }

  if (uploadedUrls.stampUrl) {
    payload.stampUrl = uploadedUrls.stampUrl;
  } else if (body.stampUrl !== undefined) {
    payload.stampUrl = sanitizeAssetUrl(body.stampUrl);
  } else if (!existing) {
    payload.stampUrl = null;
  }

  if (uploadedUrls.signatureUrl) {
    payload.signatureUrl = uploadedUrls.signatureUrl;
  } else if (body.signatureUrl !== undefined) {
    payload.signatureUrl = sanitizeAssetUrl(body.signatureUrl);
  } else if (!existing) {
    payload.signatureUrl = null;
  }

  if (body.signatureOwnerName !== undefined) {
    payload.signatureOwnerName = String(body.signatureOwnerName).trim().slice(0, 120);
  } else if (!existing) {
    payload.signatureOwnerName = "";
  }

  if (body.signatureOwnerTitle !== undefined) {
    payload.signatureOwnerTitle = String(body.signatureOwnerTitle).trim().slice(0, 120);
  } else if (!existing) {
    payload.signatureOwnerTitle = "";
  }

  if (body.defaultTaxPercent !== undefined) {
    payload.defaultTaxPercent = clampTaxPercent(body.defaultTaxPercent);
  } else if (!existing) {
    payload.defaultTaxPercent = 0;
  }

  return payload;
}

export function createBusinessProfileController({ store, logger = console }) {
  return {
    async getMyBusinessProfile(req, res) {
      try {
        const profile = await store.getProfileByOwner(req.userId);
        // Always return 200 with explicit null when no profile exists yet (never 204-with-body, F5)
        return res.status(200).json({
          success: true,
          data: profile,
        });
      } catch (err) {
        logger.error(
          JSON.stringify({
            event: "profile_get_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to load business profile.",
        });
      }
    },

    async upsertBusinessProfile(req, res) {
      try {
        const body = req.body || {};
        const existing = await store.getProfileByOwner(req.userId);
        const payload = buildProfilePayload(
          body,
          req.uploadedAssetUrls || {},
          existing
        );

        if (!payload.businessName || !payload.businessName.trim()) {
          return res.status(400).json({
            success: false,
            message: "Business name is required.",
          });
        }

        const { profile, created } = await store.upsertProfileByOwner(
          req.userId,
          payload
        );

        return res.status(created ? 201 : 200).json({
          success: true,
          message: created
            ? "Business profile created."
            : "Business profile updated.",
          data: profile,
        });
      } catch (err) {
        logger.error(
          JSON.stringify({
            event: "profile_upsert_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to save business profile.",
        });
      }
    },

    async updateBusinessProfileById(req, res) {
      try {
        const { id } = req.params;
        if (!isValidObjectIdHex(String(id || ""))) {
          return res.status(400).json({
            success: false,
            message: "Invalid business profile ID.",
          });
        }

        const existing = await store.getProfileByOwner(req.userId);
        if (!existing || String(existing._id) !== String(id)) {
          // Proper boolean success:false (never false.valueOf) and 404 non-oracle (F5/S7)
          return res.status(404).json({
            success: false,
            message: "Business profile not found.",
          });
        }

        const payload = buildProfilePayload(
          req.body || {},
          req.uploadedAssetUrls || {},
          existing
        );

        if (!payload.businessName || !payload.businessName.trim()) {
          return res.status(400).json({
            success: false,
            message: "Business name is required.",
          });
        }

        const updated = await store.updateProfileById(req.userId, id, payload);
        if (!updated) {
          return res.status(404).json({
            success: false,
            message: "Business profile not found.",
          });
        }

        return res.status(200).json({
          success: true,
          message: "Business profile updated.",
          data: updated,
        });
      } catch (err) {
        logger.error(
          JSON.stringify({
            event: "profile_update_error",
            requestId: req.requestId,
            message: err?.message,
          })
        );
        return res.status(500).json({
          success: false,
          message: "Unable to update business profile.",
        });
      }
    },
  };
}
