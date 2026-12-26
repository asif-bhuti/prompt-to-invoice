import React from "react";
import {
  computeInvoiceTotals,
  formatCurrency,
  formatDisplayDate,
  resolveAssetUrl,
} from "../lib/invoiceUtils.js";

const STATUS_LABELS = {
  paid: "Paid",
  unpaid: "Unpaid",
  overdue: "Overdue",
  draft: "Draft",
};

export default function InvoiceSheet({ invoice, profile }) {
  const items = Array.isArray(invoice?.items) ? invoice.items : [];
  const totals = computeInvoiceTotals(items, invoice?.taxPercent ?? 0);
  const currency = invoice?.currency || "GBP";
  const status = (invoice?.status || "draft").toLowerCase();

  const fromName =
    invoice?.fromBusinessName || profile?.businessName || "Your Business Name";
  const fromEmail = invoice?.fromEmail || profile?.email || "";
  const fromAddress = invoice?.fromAddress || profile?.address || "";
  const fromPhone = invoice?.fromPhone || profile?.phone || "";
  const fromTaxId = invoice?.fromTaxId || profile?.taxId || "";

  const logoSrc = resolveAssetUrl(invoice?.logoDataUrl || profile?.logoUrl);
  const stampSrc = resolveAssetUrl(invoice?.stampDataUrl || profile?.stampUrl);
  const signatureSrc = resolveAssetUrl(
    invoice?.signatureDataUrl || profile?.signatureUrl
  );
  const sigName = invoice?.signatureName || profile?.signatureOwnerName || "";
  const sigTitle = invoice?.signatureTitle || profile?.signatureOwnerTitle || "";

  return (
    <article className="a4-sheet" aria-label="A4 invoice document preview">
      <div className="sheet-top">
        <div className="sheet-issuer">
          {logoSrc ? (
            <img src={logoSrc} alt="Business logo" className="sheet-logo" />
          ) : null}
          <div className="sheet-business-name">{fromName}</div>
          {fromAddress ? (
            <div className="sheet-meta-line">{fromAddress}</div>
          ) : null}
          {fromEmail ? (
            <div className="sheet-meta-line">{fromEmail}</div>
          ) : null}
          {fromPhone ? (
            <div className="sheet-meta-line mono">{fromPhone}</div>
          ) : null}
          {fromTaxId ? (
            <div className="sheet-meta-line">
              Tax ID: <span className="mono">{fromTaxId}</span>
            </div>
          ) : null}
        </div>

        <div className="sheet-title-col">
          <div className="sheet-doc-label">Invoice</div>
          <div
            className={
              invoice?.invoiceNumber?.trim()
                ? "sheet-number mono"
                : "sheet-number sheet-number--pending"
            }
          >
            {invoice?.invoiceNumber?.trim() || "Auto-assigned on save"}
          </div>
          <div style={{ marginTop: "8px" }}>
            <span className={`status-badge status-badge--${status}`}>
              {STATUS_LABELS[status] || "Draft"}
            </span>
          </div>
        </div>
      </div>

      <div className="sheet-parties">
        <div>
          <div className="sheet-section-label">Bill to</div>
          <div className="sheet-client-name">
            {invoice?.client?.name || "Client name"}
          </div>
          {invoice?.client?.email ? (
            <div className="sheet-meta-line">{invoice.client.email}</div>
          ) : null}
          {invoice?.client?.address ? (
            <div className="sheet-meta-line">{invoice.client.address}</div>
          ) : null}
          {invoice?.client?.phone ? (
            <div className="sheet-meta-line mono">{invoice.client.phone}</div>
          ) : null}
        </div>

        <dl className="sheet-dates">
          <dt>Issued</dt>
          <dd className="mono">{formatDisplayDate(invoice?.issueDate)}</dd>
          <dt>Due</dt>
          <dd className="mono">{formatDisplayDate(invoice?.dueDate)}</dd>
          <dt>Currency</dt>
          <dd className="mono">{currency}</dd>
        </dl>
      </div>

      <table className="sheet-table">
        <thead>
          <tr>
            <th>Description</th>
            <th className="align-right">Qty</th>
            <th className="align-right">Rate</th>
            <th className="align-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 ? (
            <tr>
              <td colSpan={4} className="sheet-meta-line">
                Add at least one billable line item.
              </td>
            </tr>
          ) : (
            items.map((item, idx) => {
              const lineTotal =
                Number(item?.qty || 0) * Number(item?.unitPrice || 0);
              return (
                <tr key={item?.id || idx}>
                  <td>{item?.description || "Untitled item"}</td>
                  <td className="align-right mono">{Number(item?.qty || 0)}</td>
                  <td className="align-right mono">
                    {formatCurrency(item?.unitPrice || 0, currency)}
                  </td>
                  <td className="align-right mono">
                    {formatCurrency(lineTotal, currency)}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>

      <div className="sheet-totals">
        <div className="total-row">
          <span>Subtotal</span>
          <span className="mono">{formatCurrency(totals.subtotal, currency)}</span>
        </div>
        <div className="total-row">
          <span>Tax ({totals.taxPercent}%)</span>
          <span className="mono">{formatCurrency(totals.tax, currency)}</span>
        </div>
        <div className="total-row total-row--grand">
          <span>Total due</span>
          <span className="mono">{formatCurrency(totals.total, currency)}</span>
        </div>
      </div>

      <div className="sheet-footer">
        <div className="sheet-notes">
          {invoice?.notes || "Payment due on receipt unless otherwise agreed."}
        </div>

        {(stampSrc || signatureSrc || sigName) ? (
          <div className="sheet-signoff">
            {stampSrc ? (
              <img src={stampSrc} alt="Company stamp" className="sheet-stamp" />
            ) : null}
            {(signatureSrc || sigName) ? (
              <div className="sheet-signature-block">
                {signatureSrc ? (
                  <img
                    src={signatureSrc}
                    alt="Authorized signature"
                    className="sheet-signature-img"
                  />
                ) : null}
                {sigName ? (
                  <div className="sheet-meta-line">{sigName}</div>
                ) : null}
                {sigTitle ? (
                  <div className="sheet-meta-line">{sigTitle}</div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
