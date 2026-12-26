import React, { useState } from "react";
import {
  AlertCircle,
  FilePlus2,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { apiRequest } from "../lib/api.js";
import {
  computeInvoiceTotals,
  createEmptyDraft,
  formatCurrency,
  SYNTHETIC_PROMPT_CHIPS,
} from "../lib/invoiceUtils.js";
import InvoiceSheet from "./InvoiceSheet.jsx";

export default function WorkbenchView({
  draft,
  setDraft,
  profile,
  onSaved,
  onNotify,
}) {
  const [prompt, setPrompt] = useState(SYNTHETIC_PROMPT_CHIPS[0].prompt);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [parseStatus, setParseStatus] = useState("");
  const [promptError, setPromptError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [mobilePane, setMobilePane] = useState("edit");

  const totals = computeInvoiceTotals(draft.items, draft.taxPercent);

  function updateField(field, value) {
    setDraft((prev) => ({ ...prev, [field]: value }));
    if (saveError) setSaveError("");
  }

  function updateClient(field, value) {
    setDraft((prev) => ({
      ...prev,
      client: { ...(prev.client || {}), [field]: value },
    }));
    if (saveError) setSaveError("");
  }

  function updateItem(index, field, value) {
    setDraft((prev) => {
      const nextItems = prev.items.map((item, i) => {
        if (i !== index) return item;
        if (field === "qty" || field === "unitPrice") {
          const parsed = Number(value);
          return { ...item, [field]: Number.isFinite(parsed) ? parsed : 0 };
        }
        return { ...item, [field]: value };
      });
      return { ...prev, items: nextItems };
    });
    if (saveError) setSaveError("");
  }

  function addItem() {
    setDraft((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: String(Date.now()),
          description: "",
          qty: 1,
          unitPrice: 0,
        },
      ],
    }));
  }

  function removeItem(index) {
    setDraft((prev) => {
      if (prev.items.length <= 1) return prev;
      return {
        ...prev,
        items: prev.items.filter((_, i) => i !== index),
      };
    });
  }

  async function handleGenerateFromPrompt(overridePrompt) {
    const text = (
      typeof overridePrompt === "string" ? overridePrompt : prompt
    ).trim();
    if (!text) {
      setPromptError("Enter a short billing description before generating.");
      return;
    }

    setGenerating(true);
    setPromptError("");
    try {
      const res = await apiRequest("/api/ai/generate", {
        method: "POST",
        body: { prompt: text },
      });
      const data = res?.data || {};
      setDraft((prev) => ({
        ...prev,
        _id: null,
        invoiceNumber: "",
        issueDate: data.issueDate || prev.issueDate,
        dueDate: data.dueDate || prev.dueDate,
        fromBusinessName:
          data.fromBusinessName || profile?.businessName || prev.fromBusinessName,
        fromEmail: data.fromEmail || profile?.email || prev.fromEmail,
        fromAddress: data.fromAddress || profile?.address || prev.fromAddress,
        fromPhone: data.fromPhone || profile?.phone || prev.fromPhone,
        fromTaxId: data.fromTaxId || profile?.taxId || prev.fromTaxId,
        logoDataUrl: profile?.logoUrl || prev.logoDataUrl || null,
        stampDataUrl: profile?.stampUrl || prev.stampDataUrl || null,
        signatureDataUrl: profile?.signatureUrl || prev.signatureDataUrl || null,
        signatureName: profile?.signatureOwnerName || prev.signatureName || "",
        signatureTitle: profile?.signatureOwnerTitle || prev.signatureTitle || "",
        client: data.client || prev.client,
        items:
          Array.isArray(data.items) && data.items.length > 0
            ? data.items
            : prev.items,
        currency: data.currency || prev.currency,
        taxPercent: Number(data.taxPercent ?? prev.taxPercent ?? 0),
        status: "draft",
        notes: data.notes || prev.notes,
      }));
      const modeLabel =
        res?.mode === "live-gemini"
          ? `Parsed with ${res.model}`
          : "Parsed in local deterministic sandbox (zero Gemini API spend)";
      setParseStatus(modeLabel);
      onNotify("Draft invoice populated from prompt.");
    } catch (err) {
      setPromptError(err.message || "Could not parse invoice prompt.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveInvoice() {
    const cleanItems = draft.items.filter(
      (i) => String(i.description || "").trim().length > 0
    );
    if (cleanItems.length === 0) {
      setSaveError("Add at least one line item with a description before saving.");
      return;
    }

    setSaving(true);
    setSaveError("");

    const payload = {
      invoiceNumber: draft.invoiceNumber?.trim() || undefined,
      issueDate: draft.issueDate,
      dueDate: draft.dueDate,
      fromBusinessName: draft.fromBusinessName || profile?.businessName || "",
      fromEmail: draft.fromEmail || profile?.email || "",
      fromAddress: draft.fromAddress || profile?.address || "",
      fromPhone: draft.fromPhone || profile?.phone || "",
      fromTaxId: draft.fromTaxId || profile?.taxId || "",
      logoDataUrl: profile?.logoUrl || draft.logoDataUrl || null,
      stampDataUrl: profile?.stampUrl || draft.stampDataUrl || null,
      signatureDataUrl: profile?.signatureUrl || draft.signatureDataUrl || null,
      signatureName: profile?.signatureOwnerName || draft.signatureName || "",
      signatureTitle: profile?.signatureOwnerTitle || draft.signatureTitle || "",
      client: draft.client,
      items: cleanItems,
      currency: draft.currency,
      status: draft.status,
      taxPercent: totals.taxPercent,
      notes: draft.notes,
    };

    try {
      const isEditing = Boolean(draft._id);
      const res = await apiRequest(
        isEditing ? `/api/invoices/${draft._id}` : "/api/invoices",
        {
          method: isEditing ? "PUT" : "POST",
          body: payload,
        }
      );
      const saved = res?.data;
      if (saved) {
        setDraft(saved);
        onSaved(saved);
        onNotify(
          isEditing
            ? `Updated ${saved.invoiceNumber}.`
            : `Saved ${saved.invoiceNumber} to ledger.`
        );
      }
    } catch (err) {
      // Explicit unsaved error banner with Retry action; never silent local fallback (F3)
      setSaveError(
        err.message ||
          "Server could not save this invoice. Your draft remains open below."
      );
    } finally {
      setSaving(false);
    }
  }

  function handleResetBlank() {
    setDraft(createEmptyDraft(profile));
    setPromptError("");
    setSaveError("");
    setParseStatus("");
  }

  return (
    <section aria-label="Prompt to invoice workbench">
      <div className="page-bar">
        <div className="page-heading">
          <h1>Draft invoices from plain English</h1>
          <p className="page-subtitle">
            Parse structured line items, verify live totals on cotton stock, and
            print or save to the server ledger.
          </p>
        </div>

        <div className="page-actions no-print">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={handleResetBlank}
          >
            <FilePlus2 size={16} aria-hidden="true" />
            <span>New blank</span>
          </button>
          <button
            type="button"
            className="btn btn--card"
            onClick={() => window.print()}
          >
            <Printer size={16} aria-hidden="true" />
            <span>Print or PDF</span>
          </button>
          <button
            type="button"
            className="btn btn--ink"
            onClick={handleSaveInvoice}
            disabled={saving}
          >
            <Save size={16} aria-hidden="true" />
            <span>
              {saving
                ? "Saving"
                : draft._id
                ? "Update invoice"
                : "Save invoice"}
            </span>
          </button>
        </div>
      </div>

      <div
        className="mobile-pane-switch no-print"
        role="group"
        aria-label="Workbench mobile view switcher"
      >
        <button
          type="button"
          className="pane-switch-btn"
          aria-pressed={mobilePane === "edit"}
          onClick={() => setMobilePane("edit")}
        >
          Edit draft
        </button>
        <button
          type="button"
          className="pane-switch-btn"
          aria-pressed={mobilePane === "preview"}
          onClick={() => setMobilePane("preview")}
        >
          Preview invoice
        </button>
      </div>

      <div
        className={`workbench-grid workbench-grid--${mobilePane}`}
      >
        <div className="stock-surface panel-pad workbench-editor-col no-print">
          <div className="prompt-header">
            <h2 className="section-title" style={{ marginBottom: 0 }}>
              Natural-language prompt
            </h2>
            <span className="prompt-mode-note">
              Authenticated endpoint with deterministic local sandbox
            </span>
          </div>

          <textarea
            id="invoice-prompt-input"
            className="prompt-textarea"
            aria-label="Invoice description prompt"
            placeholder="Example: Invoice for Alder & Finch Ltd (finance@alderfinch.example): Monthly retainer £1,850, 2x workshops at £240 each, 20% VAT, Net 14"
            value={prompt}
            onChange={(e) => {
              setPrompt(e.target.value);
              if (promptError) setPromptError("");
            }}
          />

          <div className="prompt-controls">
            <div className="chip-row" aria-label="Sample invoice prompts">
              {SYNTHETIC_PROMPT_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className="prompt-chip"
                  onClick={() => {
                    setPrompt(chip.prompt);
                    handleGenerateFromPrompt(chip.prompt);
                  }}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn--ink btn--sm"
              onClick={() => handleGenerateFromPrompt()}
              disabled={generating}
            >
              <Sparkles size={15} aria-hidden="true" />
              <span>{generating ? "Parsing" : "Generate draft"}</span>
            </button>
          </div>

          {parseStatus ? (
            <div className="banner banner--info" role="status">
              <div className="banner-body">{parseStatus}</div>
            </div>
          ) : null}

          {promptError ? (
            <div className="banner banner--error" role="alert">
              <div className="banner-body">
                <AlertCircle size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>{promptError}</span>
              </div>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                onClick={() => handleGenerateFromPrompt()}
                disabled={generating}
              >
                <RefreshCw size={14} aria-hidden="true" />
                <span>Retry parse</span>
              </button>
            </div>
          ) : null}

          {saveError ? (
            <div className="banner banner--error" role="alert">
              <div className="banner-body">
                <AlertCircle size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>{saveError}</span>
              </div>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                onClick={handleSaveInvoice}
                disabled={saving}
              >
                <RefreshCw size={14} aria-hidden="true" />
                <span>Retry save</span>
              </button>
            </div>
          ) : null}

          <div className="panel-section">
            <h2 className="section-title">Invoice terms</h2>
            <div className="form-grid form-grid--3">
              <div className="field">
                <label htmlFor="inv-number">Invoice number</label>
                <input
                  id="inv-number"
                  className="input mono"
                  type="text"
                  placeholder="Auto-assigned"
                  value={draft.invoiceNumber || ""}
                  onChange={(e) => updateField("invoiceNumber", e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="inv-issue">Issue date</label>
                <input
                  id="inv-issue"
                  className="input mono"
                  type="date"
                  value={draft.issueDate || ""}
                  onChange={(e) => updateField("issueDate", e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="inv-due">Due date</label>
                <input
                  id="inv-due"
                  className="input mono"
                  type="date"
                  value={draft.dueDate || ""}
                  onChange={(e) => updateField("dueDate", e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="inv-currency">Currency</label>
                <select
                  id="inv-currency"
                  className="select"
                  value={draft.currency || "GBP"}
                  onChange={(e) => updateField("currency", e.target.value)}
                >
                  <option value="GBP">GBP (£)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="inv-status">Status</label>
                <select
                  id="inv-status"
                  className="select"
                  value={draft.status || "draft"}
                  onChange={(e) => updateField("status", e.target.value)}
                >
                  <option value="draft">Draft</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="paid">Paid</option>
                  <option value="overdue">Overdue</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="inv-tax">Tax rate (%)</label>
                <input
                  id="inv-tax"
                  className="input mono"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={draft.taxPercent ?? 0}
                  onChange={(e) => updateField("taxPercent", Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          <div className="panel-section">
            <h2 className="section-title">Client details</h2>
            <div className="form-grid">
              <div className="field field--full">
                <label htmlFor="client-name">Client name</label>
                <input
                  id="client-name"
                  className="input"
                  type="text"
                  placeholder="Company or contact name"
                  value={draft.client?.name || ""}
                  onChange={(e) => updateClient("name", e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="client-email">Billing email</label>
                <input
                  id="client-email"
                  className="input"
                  type="email"
                  placeholder="accounts@client.example"
                  value={draft.client?.email || ""}
                  onChange={(e) => updateClient("email", e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="client-phone">Phone</label>
                <input
                  id="client-phone"
                  className="input mono"
                  type="text"
                  placeholder="+44 20 7946 0000"
                  value={draft.client?.phone || ""}
                  onChange={(e) => updateClient("phone", e.target.value)}
                />
              </div>
              <div className="field field--full">
                <label htmlFor="client-address">Address</label>
                <input
                  id="client-address"
                  className="input"
                  type="text"
                  placeholder="Street, city, postcode"
                  value={draft.client?.address || ""}
                  onChange={(e) => updateClient("address", e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="panel-section">
            <div className="prompt-header">
              <h2 className="section-title" style={{ marginBottom: 0 }}>
                Line items
              </h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={addItem}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add row</span>
              </button>
            </div>

            <div className="item-col-heads" aria-hidden="true">
              <span>Description</span>
              <span className="align-right">Qty</span>
              <span className="align-right">Unit price</span>
              <span className="align-right">Line total</span>
              <span />
            </div>

            <div className="items-list">
              {draft.items.map((item, idx) => {
                const lineAmount =
                  Number(item.qty || 0) * Number(item.unitPrice || 0);
                return (
                  <div className="item-row" key={item.id || idx}>
                    <div className="item-cell item-cell--desc">
                      <span className="mobile-field-label">Description</span>
                      <input
                        className="input"
                        type="text"
                        aria-label={`Item ${idx + 1} description`}
                        placeholder="Deliverable description"
                        value={item.description}
                        onChange={(e) =>
                          updateItem(idx, "description", e.target.value)
                        }
                      />
                    </div>
                    <div className="item-cell">
                      <span className="mobile-field-label">Qty</span>
                      <input
                        className="input mono align-right"
                        type="number"
                        min="0.01"
                        step="1"
                        aria-label={`Item ${idx + 1} quantity`}
                        value={item.qty}
                        onChange={(e) => updateItem(idx, "qty", e.target.value)}
                      />
                    </div>
                    <div className="item-cell">
                      <span className="mobile-field-label">Unit price</span>
                      <input
                        className="input mono align-right"
                        type="number"
                        min="0"
                        step="0.01"
                        aria-label={`Item ${idx + 1} unit price`}
                        value={item.unitPrice}
                        onChange={(e) =>
                          updateItem(idx, "unitPrice", e.target.value)
                        }
                      />
                    </div>
                    <div className="item-cell item-cell--total">
                      <span className="mobile-field-label">Total</span>
                      <span className="item-line-total mono">
                        {formatCurrency(lineAmount, draft.currency)}
                      </span>
                    </div>
                    <div className="item-cell item-cell--action">
                      <button
                        type="button"
                        className="btn btn--ghost btn--icon"
                        aria-label={`Remove item ${idx + 1}`}
                        onClick={() => removeItem(idx)}
                        disabled={draft.items.length <= 1}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="panel-section">
            <div className="field">
              <label htmlFor="inv-notes">Payment notes</label>
              <textarea
                id="inv-notes"
                className="textarea"
                value={draft.notes || ""}
                onChange={(e) => updateField("notes", e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="preview-sticky">
          <InvoiceSheet invoice={draft} profile={profile} />
        </div>
      </div>
    </section>
  );
}
