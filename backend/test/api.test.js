import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { resolveConfig } from "../src/config/env.js";
import { createApp } from "../src/app.js";

// Valid minimal 1x1 PNG buffer (proper PNG signature + IHDR + IDAT + IEND)
const VALID_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2m0AAAAASUVORK5CYII=";
const VALID_PNG_BUFFER = Buffer.from(VALID_PNG_BASE64, "base64");

async function startTestServer(envOverrides = {}) {
  const tmpUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "pti-uploads-"));
  const config = resolveConfig({
    NODE_ENV: "test",
    DEMO_MODE: "true",
    JWT_SECRET: "test-signing-secret-32-chars-minimum-length",
    AUTH_RATE_LIMIT_MAX: "5",
    AI_RATE_LIMIT_MAX: "4",
    UPLOAD_DIR: tmpUploadDir,
    FRONTEND_DIST_DIR: path.join(os.tmpdir(), "nonexistent-dist-dir"),
    ...envOverrides,
  });

  const silentLogger = {
    info() {},
    warn() {},
    error() {},
  };

  const { app, store } = createApp({ config, logger: silentLogger });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    store,
    tmpUploadDir,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpUploadDir, { recursive: true, force: true });
    },
  };
}

async function apiJson(baseUrl, pathname, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, json, text };
}

test("S4: JWT_SECRET fails fast outside explicit non-production demo mode", () => {
  assert.throws(
    () => resolveConfig({ NODE_ENV: "production", DEMO_MODE: "false" }),
    /JWT_SECRET/
  );
  assert.throws(
    () => resolveConfig({ NODE_ENV: "production", DEMO_MODE: "true" }),
    /JWT_SECRET/
  );
  assert.throws(
    () => resolveConfig({ NODE_ENV: "development", DEMO_MODE: "false" }),
    /JWT_SECRET/
  );

  const demoCfg = resolveConfig({ NODE_ENV: "development", DEMO_MODE: "true" });
  assert.equal(demoCfg.ephemeralJwtSecret, true);
  assert.match(demoCfg.jwtSecret, /^[0-9a-f]{64}$/);
});

test("S2 + Demo Session: unauthenticated AI generate returns 401, authenticated demo parses prompt and rate limits", async () => {
  const srv = await startTestServer({ AI_RATE_LIMIT_MAX: "3" });
  try {
    // Unauthenticated call MUST fail with 401
    const unauth = await apiJson(srv.baseUrl, "/api/ai/generate", {
      method: "POST",
      body: { prompt: "Invoice Alder Ltd for £450 audit" },
    });
    assert.equal(unauth.status, 401);
    assert.equal(unauth.json.success, false);

    // Demo session issues a signed JWT
    const demo = await apiJson(srv.baseUrl, "/api/auth/demo-session", {
      method: "POST",
    });
    assert.equal(demo.status, 200);
    assert.equal(demo.json.success, true);
    assert.ok(demo.json.token);

    // Authenticated AI generate succeeds deterministically without paid API burn
    const gen1 = await apiJson(srv.baseUrl, "/api/ai/generate", {
      method: "POST",
      token: demo.json.token,
      body: {
        prompt:
          "Invoice for Northbridge Heating Ltd (billing@northbridge.example): 2x Boiler inspection at £180 each, Emergency callout £140, 20% VAT, Net 14",
      },
    });
    assert.equal(gen1.status, 200);
    assert.equal(gen1.json.success, true);
    assert.equal(gen1.json.mode, "deterministic-sandbox");
    assert.equal(gen1.json.data.currency, "GBP");
    assert.equal(gen1.json.data.taxPercent, 20);
    assert.ok(gen1.json.data.items.length >= 2);
    assert.equal(gen1.json.data.invoiceNumber, undefined);

    // Rate limit kicks in after 3 calls
    await apiJson(srv.baseUrl, "/api/ai/generate", {
      method: "POST",
      token: demo.json.token,
      body: { prompt: "Invoice client for £200 work" },
    });
    await apiJson(srv.baseUrl, "/api/ai/generate", {
      method: "POST",
      token: demo.json.token,
      body: { prompt: "Invoice client for £300 work" },
    });
    const limited = await apiJson(srv.baseUrl, "/api/ai/generate", {
      method: "POST",
      token: demo.json.token,
      body: { prompt: "Invoice client for £400 work" },
    });
    assert.equal(limited.status, 429);
    assert.equal(limited.json.success, false);
  } finally {
    await srv.close();
  }
});

test("S5 + S8: login and register rate limit at 429 and avoid email enumeration", async () => {
  const srv = await startTestServer({ AUTH_RATE_LIMIT_MAX: "4" });
  try {
    const reg1 = await apiJson(srv.baseUrl, "/api/auth/register", {
      method: "POST",
      body: {
        name: "Alice Mercer",
        email: "alice@example.com",
        password: "StrongPassword!1",
      },
    });
    assert.equal(reg1.status, 201);

    // Duplicate email registration must NOT reveal "already registered"
    const dupReg = await apiJson(srv.baseUrl, "/api/auth/register", {
      method: "POST",
      body: {
        name: "Alice Mercer",
        email: "alice@example.com",
        password: "StrongPassword!1",
      },
    });
    assert.equal(dupReg.status, 400);
    assert.doesNotMatch(dupReg.json.message, /already registered|exists/i);

    // Failed logins hit 401 then 429
    const bad1 = await apiJson(srv.baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email: "alice@example.com", password: "wrong-password" },
    });
    assert.equal(bad1.status, 401);

    const bad2 = await apiJson(srv.baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email: "nobody@example.com", password: "wrong-password" },
    });
    assert.equal(bad2.status, 401);
    assert.equal(bad1.json.message, bad2.json.message);

    // 5th auth call exceeds AUTH_RATE_LIMIT_MAX=4
    const rateLimited = await apiJson(srv.baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email: "alice@example.com", password: "wrong-password" },
    });
    assert.equal(rateLimited.status, 429);
  } finally {
    await srv.close();
  }
});

test("S3 + F1 + F4 + F5 + F6: hardened image upload, single profile upsert, bad ID guard, no blob: or null strings", async () => {
  const srv = await startTestServer({ AUTH_RATE_LIMIT_MAX: "20" });
  try {
    const reg = await apiJson(srv.baseUrl, "/api/auth/register", {
      method: "POST",
      body: {
        name: "Owen Patel",
        email: "owen@example.com",
        password: "StrongPassword!2",
      },
    });
    const token = reg.json.token;

    // Empty profile returns 200 { success: true, data: null } (never 204-with-body)
    const emptyMe = await apiJson(srv.baseUrl, "/api/business-profile/me", { token });
    assert.equal(emptyMe.status, 200);
    assert.equal(emptyMe.json.success, true);
    assert.equal(emptyMe.json.data, null);

    // Reject SVG XSS upload
    const svgForm = new FormData();
    svgForm.append("businessName", "Owen Consulting Ltd");
    svgForm.append(
      "logo",
      new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], {
        type: "image/svg+xml",
      }),
      "evil.svg"
    );
    const svgRes = await fetch(`${srv.baseUrl}/api/business-profile`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: svgForm,
    });
    assert.equal(svgRes.status, 400);

    // Reject HTML disguised as .png (magic bytes check!)
    const spoofForm = new FormData();
    spoofForm.append("businessName", "Owen Consulting Ltd");
    spoofForm.append(
      "logo",
      new Blob(["<html><body><script>alert(1)</script></body></html>"], {
        type: "image/png",
      }),
      "spoof.png"
    );
    const spoofRes = await fetch(`${srv.baseUrl}/api/business-profile`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: spoofForm,
    });
    assert.equal(spoofRes.status, 400);

    // Valid PNG upload on field "logo" succeeds + rejects blob: on stampUrl
    const okForm = new FormData();
    okForm.append("businessName", "Owen Consulting Ltd");
    okForm.append("email", "accounts@owen.example");
    okForm.append("stampUrl", "blob:http://localhost:5173/1234-dead-url");
    okForm.append("signatureUrl", "null");
    okForm.append(
      "logo",
      new Blob([VALID_PNG_BUFFER], { type: "image/png" }),
      "../../evil-name.png"
    );
    const okRes = await fetch(`${srv.baseUrl}/api/business-profile`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: okForm,
    });
    assert.equal(okRes.status, 201);
    const okJson = await okRes.json();
    assert.equal(okJson.success, true);
    assert.match(okJson.data.logoUrl, /^\/uploads\/[0-9a-f-]+\.png$/);
    assert.equal(okJson.data.stampUrl, null);
    assert.equal(okJson.data.signatureUrl, null);

    // Static /uploads serves image with X-Content-Type-Options: nosniff
    const imgRes = await fetch(`${srv.baseUrl}${okJson.data.logoUrl}`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get("x-content-type-options"), "nosniff");

    // Second POST upserts the SAME profile (single profile per owner, F4)
    const upsertRes = await apiJson(srv.baseUrl, "/api/business-profile", {
      method: "POST",
      token,
      body: { businessName: "Owen Advisory Group Ltd", defaultTaxPercent: 20 },
    });
    assert.equal(upsertRes.status, 200);
    assert.equal(upsertRes.json.data._id, okJson.data._id);
    assert.equal(upsertRes.json.data.businessName, "Owen Advisory Group Ltd");

    // Invalid ID on PUT /api/business-profile/:id returns 400 (no CastError 500)
    const badId = await apiJson(srv.baseUrl, "/api/business-profile/not-an-object-id", {
      method: "PUT",
      token,
      body: { businessName: "X" },
    });
    assert.equal(badId.status, 400);
    assert.equal(badId.json.success, false);

    // Missing profile ID returns clean boolean success: false (never dropped false.valueOf)
    const missingId = await apiJson(
      srv.baseUrl,
      "/api/business-profile/507f1f77bcf86cd799439999",
      {
        method: "PUT",
        token,
        body: { businessName: "X" },
      }
    );
    assert.equal(missingId.status, 404);
    assert.strictEqual(missingId.json.success, false);
  } finally {
    await srv.close();
  }
});

test("S7 + F2: per-tenant invoiceNumber isolation, 404 non-oracle, and atomic E11000 retry", async () => {
  const srv = await startTestServer({ AUTH_RATE_LIMIT_MAX: "20" });
  try {
    const u1 = await apiJson(srv.baseUrl, "/api/auth/register", {
      method: "POST",
      body: { name: "Tenant One", email: "t1@example.com", password: "StrongPassword!1" },
    });
    const u2 = await apiJson(srv.baseUrl, "/api/auth/register", {
      method: "POST",
      body: { name: "Tenant Two", email: "t2@example.com", password: "StrongPassword!2" },
    });

    const sampleBody = {
      invoiceNumber: "INV-SHARED-001",
      currency: "GBP",
      taxPercent: 20,
      client: { name: "Client One" },
      items: [{ id: "1", description: "Audit sprint", qty: 2, unitPrice: 500 }],
    };

    const inv1 = await apiJson(srv.baseUrl, "/api/invoices", {
      method: "POST",
      token: u1.json.token,
      body: sampleBody,
    });
    assert.equal(inv1.status, 201);
    assert.equal(inv1.json.data.subtotal, 1000);
    assert.equal(inv1.json.data.tax, 200);
    assert.equal(inv1.json.data.total, 1200);

    // Same tenant reusing same invoiceNumber gets 409
    const dupSameTenant = await apiJson(srv.baseUrl, "/api/invoices", {
      method: "POST",
      token: u1.json.token,
      body: sampleBody,
    });
    assert.equal(dupSameTenant.status, 409);

    // Different tenant CAN use the same invoiceNumber without cross-tenant collision
    const inv2 = await apiJson(srv.baseUrl, "/api/invoices", {
      method: "POST",
      token: u2.json.token,
      body: sampleBody,
    });
    assert.equal(inv2.status, 201);
    assert.equal(inv2.json.data.invoiceNumber, "INV-SHARED-001");

    // Tenant Two requesting Tenant One's invoice ID gets 404 (NEVER 403 existence oracle)
    const crossRead = await apiJson(srv.baseUrl, `/api/invoices/${inv1.json.data._id}`, {
      token: u2.json.token,
    });
    assert.equal(crossRead.status, 404);

    // Simulate duplicate-key collision on first auto-generated save to verify retry loop
    const origCreate = srv.store.createInvoice.bind(srv.store);
    let injected = false;
    srv.store.createInvoice = async (owner, payload) => {
      if (!injected) {
        injected = true;
        const dupErr = new Error("Simulated race duplicate key");
        dupErr.code = 11000;
        throw dupErr;
      }
      return origCreate(owner, payload);
    };
    const autoRetry = await apiJson(srv.baseUrl, "/api/invoices", {
      method: "POST",
      token: u1.json.token,
      body: {
        currency: "GBP",
        client: { name: "Race Client" },
        items: [{ id: "1", description: "Consulting", qty: 1, unitPrice: 250 }],
      },
    });
    assert.equal(autoRetry.status, 201);
    assert.equal(injected, true);
  } finally {
    await srv.close();
  }
});

test("S6 + N1 + N2 + S10: ReDoS-safe search, server-side pagination, lightweight DTO projection, helmet & request-id", async () => {
  const srv = await startTestServer();
  try {
    const demo = await apiJson(srv.baseUrl, "/api/auth/demo-session", {
      method: "POST",
    });
    const token = demo.json.token;

    // Create invoice with inline data URL to verify list DTO strips base64 payload (N1)
    const created = await apiJson(srv.baseUrl, "/api/invoices", {
      method: "POST",
      token,
      body: {
        currency: "GBP",
        client: { name: "Regex Target (a+)+$ Ltd", email: "regex@target.example" },
        items: [{ id: "1", description: "Hardening work", qty: 1, unitPrice: 750 }],
        logoDataUrl: `data:image/png;base64,${VALID_PNG_BASE64}`,
      },
    });
    assert.equal(created.status, 201);
    assert.ok(created.json.data.logoDataUrl);

    // Paginated list returns lightweight DTO without logoDataUrl/stampDataUrl/signatureDataUrl
    const page1 = await apiJson(srv.baseUrl, "/api/invoices?page=1&limit=3", { token });
    assert.equal(page1.status, 200);
    assert.equal(page1.json.items.length, 3);
    assert.equal(page1.json.page, 1);
    assert.equal(page1.json.limit, 3);
    assert.ok(page1.json.total >= 7);
    assert.ok(page1.json.totalPages >= 3);
    assert.equal("logoDataUrl" in page1.json.items[0], false);
    assert.equal("stampDataUrl" in page1.json.items[0], false);
    assert.equal("signatureDataUrl" in page1.json.items[0], false);

    // Helmet + Request-Id headers present
    assert.ok(page1.headers.get("x-request-id"));
    assert.equal(page1.headers.get("x-content-type-options"), "nosniff");

    // ReDoS search pattern is escaped safely and completes fast
    const t0 = Date.now();
    const redos = await apiJson(
      srv.baseUrl,
      `/api/invoices?search=${encodeURIComponent("(a+)+$")}`,
      { token }
    );
    const elapsed = Date.now() - t0;
    assert.equal(redos.status, 200);
    assert.ok(elapsed < 500, `Search took too long: ${elapsed}ms`);
    assert.equal(redos.json.items.length, 1);
    assert.match(redos.json.items[0].client.name, /\(a\+\)\+\$/);

    // Health endpoint reports live security controls
    const health = await apiJson(srv.baseUrl, "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);
    assert.ok(Array.isArray(health.json.auditControls));
    assert.ok(health.json.auditControls.length >= 10);
  } finally {
    await srv.close();
  }
});

test("Synthetic prompt chips, legacy businessProfile alias, and demo reset work end-to-end", async () => {
  const srv = await startTestServer({ AI_RATE_LIMIT_MAX: "10" });
  try {
    const demo = await apiJson(srv.baseUrl, "/api/auth/demo-session", {
      method: "POST",
    });
    const token = demo.json.token;

    const prompts = [
      {
        text: "Invoice for Alder & Finch Lettings Ltd (finance@alderfinch.example): Monthly lead-routing retainer £1,850, 2x Agent onboarding workshops at £240 each, Webhook monitoring setup £390, 20% VAT, Net 14",
        currency: "GBP",
        tax: 20,
        minItems: 3,
      },
      {
        text: "Bill to Northbridge Heating & Plumbing Ltd (billing@northbridge-hvac.example): Emergency evening callout £145, 2x Commercial boiler inspection at £190 each, Replacement pressure valve £78, 20% VAT, Net 7",
        currency: "GBP",
        tax: 20,
        minItems: 3,
      },
      {
        text: "Invoice for Carroway Property Partners DAC (ap@carroway.example): 16 hours Express security remediation at €115/hr, Automated test suite and CI audit €680, Docker deployment config €420, 0% VAT, Net 30",
        currency: "EUR",
        tax: 0,
        minItems: 3,
      },
    ];

    for (const p of prompts) {
      const res = await apiJson(srv.baseUrl, "/api/ai/generate", {
        method: "POST",
        token,
        body: { prompt: p.text },
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.data.currency, p.currency);
      assert.equal(res.json.data.taxPercent, p.tax);
      assert.ok(
        res.json.data.items.length >= p.minItems,
        `Expected >=${p.minItems} items, got ${res.json.data.items.length}`
      );
    }

    // Legacy /api/businessProfile/me alias works identically
    const legacyMe = await apiJson(srv.baseUrl, "/api/businessProfile/me", {
      token,
    });
    assert.equal(legacyMe.status, 200);
    assert.equal(legacyMe.json.data.businessName, "Kestrel Studio Ltd");

    // Reset demo restores seeded invoice count cleanly
    const reset = await apiJson(srv.baseUrl, "/api/auth/reset-demo", {
      method: "POST",
      token,
    });
    assert.equal(reset.status, 200);
    assert.equal(reset.json.invoiceCount, 6);
  } finally {
    await srv.close();
  }
});
