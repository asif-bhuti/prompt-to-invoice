import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const ALLOWED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

const PROFILE_UPLOAD_FIELDS = [
  { name: "logo", maxCount: 1 },
  { name: "stamp", maxCount: 1 },
  { name: "signature", maxCount: 1 },
  // Legacy aliases preserved for backward API compatibility (F1)
  { name: "logoName", maxCount: 1 },
  { name: "stampName", maxCount: 1 },
  { name: "signatureNameMeta", maxCount: 1 },
];

export function detectImageMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: "image/png", ext: ".png" };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: "image/jpeg", ext: ".jpg" };
  }

  // WebP: "RIFF" + 4 bytes + "WEBP"
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mime: "image/webp", ext: ".webp" };
  }

  return null;
}

export function createProfileUploadMiddleware(config) {
  fs.mkdirSync(config.uploadDir, { recursive: true });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      files: 3,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "").toLowerCase();
      const mime = String(file.mimetype || "").toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIME_TYPES.has(mime)) {
        const err = new Error(
          "Only PNG, JPEG, and WebP images up to 2 MB are allowed."
        );
        err.statusCode = 400;
        return cb(err);
      }
      return cb(null, true);
    },
  }).fields(PROFILE_UPLOAD_FIELDS);

  return function handleProfileUploads(req, res, next) {
    upload(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          const message =
            err.code === "LIMIT_FILE_SIZE"
              ? "Uploaded image exceeds the 2 MB file size limit."
              : "Invalid file upload field or file count.";
          return res.status(400).json({ success: false, message });
        }
        return res.status(err.statusCode || 400).json({
          success: false,
          message: err.message || "Invalid file upload.",
        });
      }

      const savedUrls = {};
      const filesByField = req.files || {};
      const fieldToTarget = {
        logo: "logoUrl",
        logoName: "logoUrl",
        stamp: "stampUrl",
        stampName: "stampUrl",
        signature: "signatureUrl",
        signatureNameMeta: "signatureUrl",
      };

      const writtenFiles = [];
      try {
        fs.mkdirSync(config.uploadDir, { recursive: true });

        for (const [field, targetKey] of Object.entries(fieldToTarget)) {
          const list = filesByField[field];
          if (!Array.isArray(list) || !list[0]) continue;
          const file = list[0];

          const detected = detectImageMagicBytes(file.buffer);
          if (!detected) {
            throw Object.assign(
              new Error(
                "Uploaded file failed image signature verification. Provide a valid PNG, JPEG, or WebP file."
              ),
              { statusCode: 400 }
            );
          }

          const safeFilename = `${crypto.randomUUID()}${detected.ext}`;
          const destPath = path.join(config.uploadDir, safeFilename);
          fs.writeFileSync(destPath, file.buffer, { flag: "wx" });
          writtenFiles.push(destPath);
          savedUrls[targetKey] = `/uploads/${safeFilename}`;
        }

        req.uploadedAssetUrls = savedUrls;
        return next();
      } catch (verifyErr) {
        for (const fp of writtenFiles) {
          try {
            fs.unlinkSync(fp);
          } catch {
            // best-effort cleanup
          }
        }
        return res.status(verifyErr.statusCode || 400).json({
          success: false,
          message: verifyErr.message || "Image validation failed.",
        });
      }
    });
  };
}
