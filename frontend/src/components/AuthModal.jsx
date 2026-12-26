import React, { useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { apiRequest } from "../lib/api.js";

export default function AuthModal({ onClose, onAuthenticated, onEnterDemo }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const endpoint =
        mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const body =
        mode === "register"
          ? { name: name.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const res = await apiRequest(endpoint, {
        method: "POST",
        token: "",
        body,
      });
      if (res?.token && res?.user) {
        onAuthenticated(res.token, res.user);
        onClose();
      }
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Account authentication"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="stock-surface modal-panel">
        <div className="modal-head">
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            {mode === "register" ? "Create tenant account" : "Sign in"}
          </h2>
          <button
            type="button"
            className="btn btn--ghost btn--icon"
            aria-label="Close sign in dialog"
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          <p className="sheet-meta-line" style={{ marginBottom: "14px" }}>
            Register a separate tenant account to verify per-tenant invoice
            isolation, or stay in the seeded demo workspace.
          </p>

          {error ? (
            <div
              className="banner banner--error"
              role="alert"
              style={{ marginBottom: "14px" }}
            >
              <div className="banner-body">
                <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            </div>
          ) : null}

          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {mode === "register" ? (
              <div className="field">
                <label htmlFor="auth-name">Full name</label>
                <input
                  id="auth-name"
                  className="input"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="auth-email">Email</label>
              <input
                id="auth-email"
                className="input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="auth-password">Password (min 8 characters)</label>
              <input
                id="auth-password"
                className="input"
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn--ink"
              disabled={submitting}
              style={{ marginTop: "4px" }}
            >
              {submitting
                ? "Submitting"
                : mode === "register"
                ? "Create account"
                : "Sign in"}
            </button>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "8px",
                paddingTop: "8px",
              }}
            >
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login");
                  setError("");
                }}
              >
                {mode === "login" ? "Need a new account?" : "Use existing account"}
              </button>

              <button
                type="button"
                className="btn btn--card btn--sm"
                onClick={() => {
                  onEnterDemo();
                  onClose();
                }}
              >
                Use live demo
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
