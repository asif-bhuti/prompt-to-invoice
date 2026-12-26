const TOKEN_KEY = "pti_auth_token";

export const API_BASE = (import.meta.env.VITE_API_BASE || "").replace(/\/+$/, "");

export function getStoredToken() {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      window.sessionStorage.setItem(TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

export function buildApiUrl(path) {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE}${normalized}`;
}

export class ApiError extends Error {
  constructor(message, status = 0, payload = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

export async function apiRequest(
  path,
  { method = "GET", body, token, isFormData = false, signal } = {}
) {
  const authToken = token !== undefined ? token : getStoredToken();
  const headers = {};
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  if (!isFormData && body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response;
  try {
    response = await fetch(buildApiUrl(path), {
      method,
      headers,
      body:
        body === undefined
          ? undefined
          : isFormData
          ? body
          : JSON.stringify(body),
      signal,
    });
  } catch {
    throw new ApiError(
      "Could not reach the server. Check your connection and retry.",
      0
    );
  }

  const rawText = await response.text();
  let parsed = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const msg =
      parsed?.message ||
      `Request failed with status ${response.status}.`;
    throw new ApiError(msg, response.status, parsed);
  }

  return parsed;
}
