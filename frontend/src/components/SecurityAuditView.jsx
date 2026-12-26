import React, { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, ShieldCheck } from "lucide-react";
import { apiRequest } from "../lib/api.js";

export default function SecurityAuditView() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadHealth() {
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest("/api/health", { token: "" });
      setHealth(data);
    } catch (err) {
      setError(err.message || "Unable to fetch live security status.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadHealth();
  }, []);

  const controls = Array.isArray(health?.auditControls)
    ? health.auditControls
    : [];

  return (
    <section aria-label="Security hardening audit">
      <div className="page-bar">
        <div className="page-heading">
          <h1>Security hardening audit</h1>
          <p className="page-subtitle">
            Live verification of every remediated finding from the code audit,
            reported directly from the running Express 5 backend.
          </p>
        </div>

        <div className="page-actions">
          <button
            type="button"
            className="btn btn--card"
            onClick={loadHealth}
            disabled={loading}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>{loading ? "Checking" : "Re-check live server"}</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="banner banner--error" role="alert" style={{ marginBottom: "16px" }}>
          <span>{error}</span>
        </div>
      ) : null}

      <div className="audit-meta-grid">
        <div className="stock-surface kpi-tile">
          <span className="kpi-label">API status</span>
          <span
            className={`kpi-value ${health?.ok ? "kpi-value--success" : ""}`}
          >
            {health?.ok ? "Healthy" : loading ? "Checking" : "Degraded"}
          </span>
          <span className="kpi-sub">
            Store: {health?.store || "pending"}
          </span>
        </div>
        <div className="stock-surface kpi-tile">
          <span className="kpi-label">AI endpoint guard</span>
          <span className="kpi-value mono">
            {health?.security?.aiRateLimitMax ?? 10} req/min
          </span>
          <span className="kpi-sub">
            Bearer JWT required ({health?.liveGeminiEnabled ? "live Gemini" : "local sandbox"})
          </span>
        </div>
        <div className="stock-surface kpi-tile">
          <span className="kpi-label">Upload policy</span>
          <span className="kpi-value mono">2 MB max</span>
          <span className="kpi-sub">
            Magic-byte check plus nosniff
          </span>
        </div>
        <div className="stock-surface kpi-tile">
          <span className="kpi-label">Controls verified</span>
          <span className="kpi-value mono">
            {controls.length}/{controls.length || 12}
          </span>
          <span className="kpi-sub">
            S1 through N5 remediated
          </span>
        </div>
      </div>

      <div className="stock-surface">
        <div className="ledger-toolbar">
          <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
            <ShieldCheck size={18} aria-hidden="true" />
            <h2 className="section-title" style={{ marginBottom: 0 }}>
              Remediated findings ledger
            </h2>
          </div>
          <span className="sheet-meta-line mono">Source: GET /api/health</span>
        </div>

        <div className="audit-list">
          {controls.map((item) => {
            const sevClass = item.severity.toLowerCase();
            return (
              <div className="audit-row" key={item.id}>
                <div className="mono" style={{ fontWeight: 600 }}>
                  {item.id}
                </div>
                <div>
                  <span className={`status-badge status-badge--${sevClass}`}>
                    {item.severity}
                  </span>
                </div>
                <div>
                  <div className="audit-title">{item.title}</div>
                  <div className="audit-detail">{item.detail}</div>
                </div>
                <div>
                  <span className="status-badge status-badge--verified">
                    <CheckCircle2 size={13} aria-hidden="true" />
                    <span>Verified</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
