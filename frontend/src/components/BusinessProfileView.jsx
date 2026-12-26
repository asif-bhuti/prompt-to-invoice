import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Save, Upload } from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { resolveAssetUrl } from "../lib/invoiceUtils.js";

const ALLOWED_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_BYTES = 2 * 1024 * 1024;

const ASSET_SLOTS = [
  { key: "logo", urlField: "logoUrl", label: "Company logo" },
  { key: "stamp", urlField: "stampUrl", label: "Company stamp" },
  { key: "signature", urlField: "signatureUrl", label: "Signature image" },
];

export default function BusinessProfileView({ profile, onProfileSaved, onNotify }) {
  const [form, setForm] = useState({
    businessName: "",
    email: "",
    address: "",
    phone: "",
    taxId: "",
    signatureOwnerName: "",
    signatureOwnerTitle: "",
    defaultTaxPercent: 20,
    logoUrl: null,
    stampUrl: null,
    signatureUrl: null,
  });

  const [pendingFiles, setPendingFiles] = useState({});
  const [localPreviews, setLocalPreviews] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedBanner, setSavedBanner] = useState("");

  useEffect(() => {
    if (!profile) return;
    setForm({
      businessName: profile.businessName || "",
      email: profile.email || "",
      address: profile.address || "",
      phone: profile.phone || "",
      taxId: profile.taxId || "",
      signatureOwnerName: profile.signatureOwnerName || "",
      signatureOwnerTitle: profile.signatureOwnerTitle || "",
      defaultTaxPercent: Number(profile.defaultTaxPercent ?? 0),
      logoUrl: profile.logoUrl || null,
      stampUrl: profile.stampUrl || null,
      signatureUrl: profile.signatureUrl || null,
    });
  }, [profile]);

  function handleFieldChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (error) setError("");
    if (savedBanner) setSavedBanner("");
  }

  function handleFileSelected(slotKey, file) {
    setError("");
    setSavedBanner("");
    if (!file) return;

    if (!ALLOWED_MIMES.has(file.type)) {
      setError(
        `${file.name} was rejected. Only PNG, JPEG, and WebP images are permitted.`
      );
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(`${file.name} exceeds the 2 MB upload limit.`);
      return;
    }

    // Keep real File object for multipart upload; preview locally without persisting blob: URLs (F1)
    setPendingFiles((prev) => ({ ...prev, [slotKey]: file }));
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLocalPreviews((prev) => ({ ...prev, [slotKey]: reader.result }));
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    if (!form.businessName.trim()) {
      setError("Business name is required.");
      return;
    }

    setSaving(true);
    setError("");
    setSavedBanner("");

    try {
      const fd = new FormData();
      fd.append("businessName", form.businessName.trim());
      fd.append("email", form.email.trim());
      fd.append("address", form.address.trim());
      fd.append("phone", form.phone.trim());
      fd.append("taxId", form.taxId.trim());
      fd.append("signatureOwnerName", form.signatureOwnerName.trim());
      fd.append("signatureOwnerTitle", form.signatureOwnerTitle.trim());
      fd.append("defaultTaxPercent", String(form.defaultTaxPercent ?? 0));

      for (const slot of ASSET_SLOTS) {
        if (pendingFiles[slot.key]) {
          fd.append(slot.key, pendingFiles[slot.key]);
        } else if (form[slot.urlField]) {
          // Only pass validated server URLs, never blob: URLs
          const safe = resolveAssetUrl(form[slot.urlField]);
          if (safe) fd.append(slot.urlField, form[slot.urlField]);
        }
      }

      const res = await apiRequest("/api/business-profile", {
        method: "POST",
        body: fd,
        isFormData: true,
      });
      if (res?.data) {
        setPendingFiles({});
        setLocalPreviews({});
        onProfileSaved(res.data);
        setSavedBanner(
          "Business profile saved via single-profile atomic upsert."
        );
        onNotify("Business profile updated.");
      }
    } catch (err) {
      setError(err.message || "Unable to save business profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="Business profile editor">
      <div className="page-bar">
        <div className="page-heading">
          <h1>Business profile</h1>
          <p className="page-subtitle">
            One canonical profile per account. Uploaded images are verified by
            file signature, capped at 2 MB, and served with nosniff headers.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="submit"
            form="business-profile-form"
            className="btn btn--ink"
            disabled={saving}
          >
            <Save size={16} aria-hidden="true" />
            <span>{saving ? "Saving" : "Save business profile"}</span>
          </button>
        </div>
      </div>

      <div className="profile-grid">
        <form
          id="business-profile-form"
          className="stock-surface panel-pad"
          onSubmit={handleSaveProfile}
        >
          <h2 className="section-title">Issuer details</h2>

          {error ? (
            <div className="banner banner--error" role="alert" style={{ marginBottom: "14px" }}>
              <div className="banner-body">
                <AlertCircle size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            </div>
          ) : null}

          {savedBanner ? (
            <div className="banner banner--success" role="status" style={{ marginBottom: "14px" }}>
              <div className="banner-body">
                <CheckCircle2 size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>{savedBanner}</span>
              </div>
            </div>
          ) : null}

          <div className="form-grid">
            <div className="field field--full">
              <label htmlFor="bp-name">Registered business name</label>
              <input
                id="bp-name"
                className="input"
                type="text"
                required
                value={form.businessName}
                onChange={(e) => handleFieldChange("businessName", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="bp-email">Accounts email</label>
              <input
                id="bp-email"
                className="input"
                type="email"
                value={form.email}
                onChange={(e) => handleFieldChange("email", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="bp-phone">Phone number</label>
              <input
                id="bp-phone"
                className="input mono"
                type="text"
                value={form.phone}
                onChange={(e) => handleFieldChange("phone", e.target.value)}
              />
            </div>

            <div className="field field--full">
              <label htmlFor="bp-address">Registered address</label>
              <input
                id="bp-address"
                className="input"
                type="text"
                value={form.address}
                onChange={(e) => handleFieldChange("address", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="bp-taxid">VAT or Tax ID</label>
              <input
                id="bp-taxid"
                className="input mono"
                type="text"
                value={form.taxId}
                onChange={(e) => handleFieldChange("taxId", e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="bp-taxpct">Default tax rate (%)</label>
              <input
                id="bp-taxpct"
                className="input mono"
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={form.defaultTaxPercent}
                onChange={(e) =>
                  handleFieldChange("defaultTaxPercent", Number(e.target.value))
                }
              />
            </div>

            <div className="field">
              <label htmlFor="bp-sig-name">Signatory name</label>
              <input
                id="bp-sig-name"
                className="input"
                type="text"
                value={form.signatureOwnerName}
                onChange={(e) =>
                  handleFieldChange("signatureOwnerName", e.target.value)
                }
              />
            </div>

            <div className="field">
              <label htmlFor="bp-sig-title">Signatory role</label>
              <input
                id="bp-sig-title"
                className="input"
                type="text"
                value={form.signatureOwnerTitle}
                onChange={(e) =>
                  handleFieldChange("signatureOwnerTitle", e.target.value)
                }
              />
            </div>
          </div>

          <div className="panel-section">
            <h2 className="section-title">Brand assets (PNG, JPEG, WebP up to 2 MB)</h2>
            <div className="upload-slot-grid">
              {ASSET_SLOTS.map((slot) => {
                const previewUrl =
                  localPreviews[slot.key] || resolveAssetUrl(form[slot.urlField]);
                const inputId = `upload-${slot.key}`;
                return (
                  <div className="upload-slot" key={slot.key}>
                    <span className="kpi-label">{slot.label}</span>
                    <div className="upload-thumb-box">
                      {previewUrl ? (
                        <img
                          src={previewUrl}
                          alt={slot.label}
                          className="upload-thumb"
                        />
                      ) : (
                        <span className="sheet-meta-line">No file uploaded</span>
                      )}
                    </div>
                    <input
                      id={inputId}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="file-input-hidden"
                      onChange={(e) =>
                        handleFileSelected(slot.key, e.target.files?.[0] || null)
                      }
                    />
                    <label
                      htmlFor={inputId}
                      className="btn btn--ghost btn--sm"
                      style={{ cursor: "pointer" }}
                    >
                      <Upload size={14} aria-hidden="true" />
                      <span>
                        {pendingFiles[slot.key] ? "Change file" : "Upload image"}
                      </span>
                    </label>
                  </div>
                );
              })}
            </div>
          </div>

        </form>

        <aside className="stock-surface panel-pad" aria-label="Live letterhead preview">
          <h2 className="section-title">Letterhead header preview</h2>
          <p className="sheet-meta-line" style={{ marginBottom: "16px" }}>
            Applied automatically to every new invoice generated in the workbench.
          </p>

          <div className="panel-section" style={{ marginTop: 0 }}>
            {localPreviews.logo || resolveAssetUrl(form.logoUrl) ? (
              <img
                src={localPreviews.logo || resolveAssetUrl(form.logoUrl)}
                alt="Letterhead logo preview"
                className="sheet-logo"
              />
            ) : null}
            <div className="sheet-business-name">
              {form.businessName || "Business name"}
            </div>
            {form.address ? (
              <div className="sheet-meta-line">{form.address}</div>
            ) : null}
            {form.email ? (
              <div className="sheet-meta-line">{form.email}</div>
            ) : null}
            {form.phone ? (
              <div className="sheet-meta-line mono">{form.phone}</div>
            ) : null}
            {form.taxId ? (
              <div className="sheet-meta-line">
                Tax ID: <span className="mono">{form.taxId}</span>
              </div>
            ) : null}
          </div>

          <div className="panel-section">
            <div className="kpi-label">Default tax rate</div>
            <div className="kpi-value mono">{Number(form.defaultTaxPercent || 0)}%</div>
          </div>

          <div className="panel-section">
            <div className="kpi-label">Sign-off assets</div>
            <div className="profile-signoff-preview">
              {localPreviews.stamp || resolveAssetUrl(form.stampUrl) ? (
                <img
                  src={localPreviews.stamp || resolveAssetUrl(form.stampUrl)}
                  alt="Company stamp preview"
                  className="sheet-stamp"
                />
              ) : null}
              <div className="profile-signoff-meta">
                {localPreviews.signature || resolveAssetUrl(form.signatureUrl) ? (
                  <img
                    src={
                      localPreviews.signature || resolveAssetUrl(form.signatureUrl)
                    }
                    alt="Authorized signature preview"
                    className="sheet-signature-img"
                    style={{ marginLeft: 0 }}
                  />
                ) : null}
                {form.signatureOwnerName ? (
                  <div className="sheet-meta-line">
                    {form.signatureOwnerName}
                    {form.signatureOwnerTitle ? `, ${form.signatureOwnerTitle}` : ""}
                  </div>
                ) : (
                  <div className="sheet-meta-line">No signatory details set</div>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
