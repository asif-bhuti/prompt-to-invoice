import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { apiRequest } from "../lib/api.js";
import { formatCurrency, formatDisplayDate } from "../lib/invoiceUtils.js";
import InvoiceSheet from "./InvoiceSheet.jsx";

const STATUS_FILTERS = [
  { key: "all", label: "All" },
  { key: "paid", label: "Paid" },
  { key: "unpaid", label: "Unpaid" },
  { key: "overdue", label: "Overdue" },
  { key: "draft", label: "Draft" },
];

const NEXT_STATUS = {
  draft: "unpaid",
  unpaid: "paid",
  paid: "unpaid",
  overdue: "paid",
};

export default function InvoicesLedgerView({
  profile,
  refreshNonce,
  onEditInvoice,
  onCountChange,
  onNotify,
}) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [ledger, setLedger] = useState({
    items: [],
    page: 1,
    limit: 5,
    total: 0,
    totalPages: 1,
    summary: {
      totalCount: 0,
      paidCount: 0,
      unpaidCount: 0,
      overdueCount: 0,
      draftCount: 0,
      paidTotal: 0,
      unpaidTotal: 0,
      overdueTotal: 0,
      draftTotal: 0,
    },
  });

  const [inspecting, setInspecting] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim().slice(0, 100));
      setPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "5",
      });
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (debouncedSearch) params.set("search", debouncedSearch);

      const res = await apiRequest(`/api/invoices?${params.toString()}`);
      setLedger({
        items: Array.isArray(res?.items) ? res.items : [],
        page: res?.page || 1,
        limit: res?.limit || 5,
        total: res?.total || 0,
        totalPages: res?.totalPages || 1,
        summary: res?.summary || ledger.summary,
      });
      if (typeof onCountChange === "function") {
        onCountChange(res?.summary?.totalCount ?? res?.total ?? 0);
      }
    } catch (err) {
      setError(err.message || "Unable to load invoice ledger.");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, debouncedSearch, refreshNonce]);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  async function handleInspect(id) {
    try {
      const res = await apiRequest(`/api/invoices/${id}`);
      setInspecting(res?.data || null);
    } catch (err) {
      onNotify(err.message || "Unable to inspect invoice.", true);
    }
  }

  async function handleOpenInWorkbench(id) {
    try {
      const res = await apiRequest(`/api/invoices/${id}`);
      if (res?.data) {
        onEditInvoice(res.data);
      }
    } catch (err) {
      onNotify(err.message || "Unable to open invoice for editing.", true);
    }
  }

  async function handleToggleStatus(row) {
    const nextStatus = NEXT_STATUS[row.status] || "paid";
    try {
      await apiRequest(`/api/invoices/${row._id}`, {
        method: "PUT",
        body: { status: nextStatus },
      });
      onNotify(`${row.invoiceNumber} marked ${nextStatus}.`);
      fetchInvoices();
    } catch (err) {
      onNotify(err.message || "Unable to update status.", true);
    }
  }

  async function handleDelete(id, invoiceNumber) {
    try {
      await apiRequest(`/api/invoices/${id}`, { method: "DELETE" });
      setConfirmDeleteId(null);
      onNotify(`Deleted ${invoiceNumber}.`);
      fetchInvoices();
    } catch (err) {
      onNotify(err.message || "Unable to delete invoice.", true);
    }
  }

  const { summary } = ledger;

  return (
    <section aria-label="Server-paginated invoice ledger">
      <div className="page-bar">
        <div className="page-heading">
          <h1>Invoice ledger</h1>
          <p className="page-subtitle">
            Server-paginated records with escaped search, owner-scoped lookups,
            and lightweight list payloads.
          </p>
        </div>
      </div>

      <div className="summary-strip">
        <div className="stock-surface kpi-tile">
          <span className="kpi-label">Settled total</span>
          <span className="kpi-value kpi-value--success mono">
            {formatCurrency(summary.paidTotal, "GBP")}
          </span>
          <span className="kpi-sub">
            <span className="mono">{summary.paidCount}</span> paid{" "}
            {summary.paidCount === 1 ? "invoice" : "invoices"}
          </span>
        </div>
        <div className="stock-surface kpi-tile">
          <span className="kpi-label">Awaiting payment</span>
          <span className="kpi-value mono">
            {formatCurrency(summary.unpaidTotal, "GBP")}
          </span>
          <span className="kpi-sub">
            <span className="mono">{summary.unpaidCount}</span> unpaid{" "}
            {summary.unpaidCount === 1 ? "invoice" : "invoices"}
          </span>
        </div>
        <div
          className={`stock-surface kpi-tile ${
            summary.overdueCount > 0 ? "kpi-tile--alert" : ""
          }`}
        >
          <span className="kpi-label">Overdue balance</span>
          <span
            className={`kpi-value mono ${
              summary.overdueCount > 0 ? "kpi-value--error" : ""
            }`}
          >
            {formatCurrency(summary.overdueTotal, "GBP")}
          </span>
          <span className="kpi-sub">
            <span className="mono">{summary.overdueCount}</span> overdue{" "}
            {summary.overdueCount === 1 ? "invoice" : "invoices"}
          </span>
        </div>
        <div className="stock-surface kpi-tile">
          <span className="kpi-label">Draft ledger</span>
          <span className="kpi-value mono">
            {formatCurrency(summary.draftTotal, "GBP")}
          </span>
          <span className="kpi-sub">
            <span className="mono">{summary.draftCount}</span> open{" "}
            {summary.draftCount === 1 ? "draft" : "drafts"}
          </span>
        </div>
      </div>

      <div className="stock-surface">
        <div className="ledger-toolbar">
          <div className="search-wrap">
            <Search size={15} className="search-icon" aria-hidden="true" />
            <input
              type="search"
              className="input search-input"
              aria-label="Search invoices by number, client, or email"
              placeholder="Search invoice number, client, or email"
              maxLength={100}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="filter-pills" role="group" aria-label="Filter by status">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                className="filter-pill"
                aria-pressed={statusFilter === f.key}
                onClick={() => {
                  setStatusFilter(f.key);
                  setPage(1);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <div className="panel-pad">
            <div className="banner banner--error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                onClick={fetchInvoices}
              >
                Retry
              </button>
            </div>
          </div>
        ) : null}

        <div className="table-scroll">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Client</th>
                <th>Issued</th>
                <th>Due</th>
                <th>Status</th>
                <th className="align-right">Total</th>
                <th className="align-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="sheet-meta-line">
                    Loading server ledger
                  </td>
                </tr>
              ) : ledger.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="sheet-meta-line">
                    No invoices match the current filter.
                  </td>
                </tr>
              ) : (
                ledger.items.map((row) => (
                  <tr key={row._id}>
                    <td className="ledger-cell-inv mono">{row.invoiceNumber}</td>
                    <td className="ledger-cell-client">
                      <div style={{ fontWeight: 500 }}>
                        {row.client?.name || "Unnamed client"}
                      </div>
                      {row.client?.email ? (
                        <div className="sheet-meta-line">{row.client.email}</div>
                      ) : null}
                    </td>
                    <td className="ledger-cell-date mono">
                      {formatDisplayDate(row.issueDate)}
                    </td>
                    <td className="ledger-cell-due mono">
                      {formatDisplayDate(row.dueDate)}
                    </td>
                    <td className="ledger-cell-status">
                      <button
                        type="button"
                        className={`status-badge status-badge--${row.status}`}
                        style={{ border: "none", cursor: "pointer" }}
                        title="Click to cycle status"
                        onClick={() => handleToggleStatus(row)}
                      >
                        {row.status.charAt(0).toUpperCase() + row.status.slice(1)}
                      </button>
                    </td>
                    <td className="ledger-cell-total align-right mono">
                      {formatCurrency(row.total, row.currency)}
                    </td>
                    <td className="ledger-cell-actions align-right">
                      {confirmDeleteId === row._id ? (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn--danger btn--sm"
                            onClick={() =>
                              handleDelete(row._id, row.invoiceNumber)
                            }
                          >
                            Confirm delete
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn--ghost btn--icon"
                            aria-label={`Inspect ${row.invoiceNumber}`}
                            onClick={() => handleInspect(row._id)}
                          >
                            <Eye size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--icon"
                            aria-label={`Edit ${row.invoiceNumber}`}
                            onClick={() => handleOpenInWorkbench(row._id)}
                          >
                            <Pencil size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--icon"
                            aria-label={`Delete ${row.invoiceNumber}`}
                            onClick={() => setConfirmDeleteId(row._id)}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="pagination-bar">
          <span>
            Page <span className="mono">{ledger.page}</span> of{" "}
            <span className="mono">{ledger.totalPages}</span> (
            <span className="mono">{ledger.total}</span> matching records)
          </span>
          <div className="row-actions">
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              disabled={ledger.page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={15} aria-hidden="true" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              disabled={ledger.page >= ledger.totalPages || loading}
              onClick={() => setPage((p) => Math.min(ledger.totalPages, p + 1))}
            >
              <span>Next</span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {inspecting ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Invoice ${inspecting.invoiceNumber} preview`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspecting(null);
          }}
        >
          <div className="stock-surface modal-panel modal-panel--wide">
            <div className="modal-head">
              <h2 className="section-title" style={{ marginBottom: 0 }}>
                Invoice {inspecting.invoiceNumber}
              </h2>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn--ink btn--sm"
                  onClick={() => {
                    onEditInvoice(inspecting);
                    setInspecting(null);
                  }}
                >
                  Open in workbench
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--icon"
                  aria-label="Close preview"
                  onClick={() => setInspecting(null)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="modal-body">
              <InvoiceSheet invoice={inspecting} profile={profile} />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
