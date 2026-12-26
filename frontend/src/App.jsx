import React, { useCallback, useEffect, useState } from "react";
import {
  Building2,
  FileText,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  UserCircle2,
  X,
} from "lucide-react";
import { apiRequest, getStoredToken, setStoredToken } from "./lib/api.js";
import { createInitialDemoDraft } from "./lib/invoiceUtils.js";
import WorkbenchView from "./components/WorkbenchView.jsx";
import InvoicesLedgerView from "./components/InvoicesLedgerView.jsx";
import BusinessProfileView from "./components/BusinessProfileView.jsx";
import SecurityAuditView from "./components/SecurityAuditView.jsx";
import AuthModal from "./components/AuthModal.jsx";

export default function App() {
  const [activeTab, setActiveTab] = useState("workbench");
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [draft, setDraft] = useState(() => createInitialDemoDraft(null));
  const [invoiceCount, setInvoiceCount] = useState(6);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState("");
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((message, isError = false) => {
    const id = `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, isError }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const hydrateWorkspace = useCallback(async (token) => {
    const [profileRes, listRes] = await Promise.all([
      apiRequest("/api/business-profile/me", { token }).catch(() => ({
        data: null,
      })),
      apiRequest("/api/invoices?page=1&limit=5", { token }).catch(() => ({
        total: 0,
      })),
    ]);

    const loadedProfile = profileRes?.data || null;
    setProfile(loadedProfile);
    setDraft(createInitialDemoDraft(loadedProfile));
    setInvoiceCount(listRes?.summary?.totalCount ?? listRes?.total ?? 0);
    setRefreshNonce((n) => n + 1);
  }, []);

  const startDemoSession = useCallback(async () => {
    setBooting(true);
    setBootError("");
    try {
      const res = await apiRequest("/api/auth/demo-session", {
        method: "POST",
        token: "",
      });
      if (res?.token && res?.user) {
        setStoredToken(res.token);
        setUser(res.user);
        await hydrateWorkspace(res.token);
      }
    } catch (err) {
      setBootError(err.message || "Unable to connect to the workspace server.");
    } finally {
      setBooting(false);
    }
  }, [hydrateWorkspace]);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      const existingToken = getStoredToken();
      if (existingToken) {
        try {
          const meRes = await apiRequest("/api/auth/me", {
            token: existingToken,
          });
          if (!cancelled && meRes?.user) {
            setUser(meRes.user);
            await hydrateWorkspace(existingToken);
            setBooting(false);
            return;
          }
        } catch {
          setStoredToken("");
        }
      }
      if (!cancelled) {
        await startDemoSession();
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, [hydrateWorkspace, startDemoSession]);

  async function handleAuthenticated(token, authedUser) {
    setStoredToken(token);
    setUser(authedUser);
    await hydrateWorkspace(token);
    notify(`Signed in as ${authedUser.name}.`);
  }

  async function handleResetDemo() {
    try {
      await apiRequest("/api/auth/reset-demo", { method: "POST" });
      await startDemoSession();
      notify("Demo data reset to clean synthetic state.");
    } catch (err) {
      notify(err.message || "Unable to reset demo data.", true);
    }
  }

  function handleEditInvoice(inv) {
    setDraft(inv);
    setActiveTab("workbench");
  }

  function handleProfileSaved(updatedProfile) {
    setProfile(updatedProfile);
    setDraft((prev) => ({
      ...prev,
      fromBusinessName: updatedProfile.businessName || prev.fromBusinessName,
      fromEmail: updatedProfile.email || prev.fromEmail,
      fromAddress: updatedProfile.address || prev.fromAddress,
      fromPhone: updatedProfile.phone || prev.fromPhone,
      fromTaxId: updatedProfile.taxId || prev.fromTaxId,
      logoDataUrl: updatedProfile.logoUrl || null,
      stampDataUrl: updatedProfile.stampUrl || null,
      signatureDataUrl: updatedProfile.signatureUrl || null,
      signatureName: updatedProfile.signatureOwnerName || "",
      signatureTitle: updatedProfile.signatureOwnerTitle || "",
    }));
  }

  return (
    <div className="app-shell">
      <header className="app-header no-print">
        <div className="container header-inner">
          <a
            href="#workbench"
            className="brand-lockup"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab("workbench");
            }}
          >
            <span className="brand-mark" aria-hidden="true">
              <ReceiptText size={16} />
            </span>
            <span className="brand-name">PromptToInvoice</span>
          </a>

          <nav aria-label="Workspace navigation">
            <div className="tab-rail" role="tablist" aria-label="Workspace views">
              <button
                type="button"
                role="tab"
                data-tab="workbench"
                className="sf-tab"
                aria-selected={activeTab === "workbench"}
                onClick={() => setActiveTab("workbench")}
              >
                <FileText size={15} aria-hidden="true" />
                <span>Workbench</span>
              </button>

              <button
                type="button"
                role="tab"
                data-tab="invoices"
                className="sf-tab"
                aria-selected={activeTab === "invoices"}
                onClick={() => setActiveTab("invoices")}
              >
                <ReceiptText size={15} aria-hidden="true" />
                <span>Invoices</span>
                <span className="tab-count">{invoiceCount}</span>
              </button>

              <button
                type="button"
                role="tab"
                data-tab="profile"
                className="sf-tab"
                aria-selected={activeTab === "profile"}
                onClick={() => setActiveTab("profile")}
              >
                <Building2 size={15} aria-hidden="true" />
                <span>Business profile</span>
              </button>

              <button
                type="button"
                role="tab"
                data-tab="security"
                className="sf-tab"
                aria-selected={activeTab === "security"}
                onClick={() => setActiveTab("security")}
              >
                <ShieldCheck size={15} aria-hidden="true" />
                <span>Security audit</span>
              </button>
            </div>
          </nav>

          <div className="header-actions">
            {user?.isDemo ? (
              <span
                className="session-pill session-pill--desktop"
                title="Synthetic data only, zero paid API spend"
              >
                Demo mode (zero API spend)
              </span>
            ) : user ? (
              <span className="session-pill session-pill--desktop">
                {user.name}
              </span>
            ) : null}

            {user?.isDemo ? (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={handleResetDemo}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset</span>
              </button>
            ) : null}

            <button
              type="button"
              className="btn btn--card btn--sm"
              onClick={() => setShowAuthModal(true)}
            >
              <UserCircle2 size={15} aria-hidden="true" />
              <span>{user?.isDemo ? "Sign in" : "Account"}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="app-main">
        <div className="container">
          {booting ? (
            <div className="stock-surface panel-pad">
              <p className="sheet-meta-line">
                Initializing demo invoice workspace
              </p>
            </div>
          ) : bootError ? (
            <div className="stock-surface panel-pad">
              <div className="banner banner--error" role="alert">
                <span>{bootError}</span>
                <button
                  type="button"
                  className="btn btn--danger btn--sm"
                  onClick={startDemoSession}
                >
                  Retry connection
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeTab === "workbench" ? (
                <WorkbenchView
                  draft={draft}
                  setDraft={setDraft}
                  profile={profile}
                  onSaved={() => {
                    setRefreshNonce((n) => n + 1);
                    setInvoiceCount((c) => (draft._id ? c : c + 1));
                  }}
                  onNotify={notify}
                />
              ) : null}

              {activeTab === "invoices" ? (
                <InvoicesLedgerView
                  profile={profile}
                  refreshNonce={refreshNonce}
                  onEditInvoice={handleEditInvoice}
                  onCountChange={setInvoiceCount}
                  onNotify={notify}
                />
              ) : null}

              {activeTab === "profile" ? (
                <BusinessProfileView
                  profile={profile}
                  onProfileSaved={handleProfileSaved}
                  onNotify={notify}
                />
              ) : null}

              {activeTab === "security" ? <SecurityAuditView /> : null}
            </>
          )}
        </div>
      </main>

      {showAuthModal ? (
        <AuthModal
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={handleAuthenticated}
          onEnterDemo={startDemoSession}
        />
      ) : null}

      <div className="toast-region no-print" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast ${t.isError ? "toast--error" : ""}`}
            role="status"
          >
            <span>{t.message}</span>
            <button
              type="button"
              className="btn btn--icon"
              aria-label="Dismiss message"
              style={{ minHeight: "26px", width: "26px", color: "inherit", background: "transparent" }}
              onClick={() =>
                setToasts((prev) => prev.filter((item) => item.id !== t.id))
              }
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
