import { subscribeMember, getMemberState, logout } from "/js/wix/member-store.js";

export function waitForMember() {
  return new Promise((resolve) => {
    let unsubscribe = () => {};
    let settled = false;
    const finish = (state) => {
      if (settled || state.loading) return;
      settled = true;
      unsubscribe();
      resolve(state);
    };
    unsubscribe = subscribeMember(finish);
    finish(getMemberState());
  });
}

export async function requireMember() {
  const state = await waitForMember();
  if (!state.loggedIn) {
    const returnTo = location.pathname + location.search;
    location.replace(`/login.html?returnTo=${encodeURIComponent(returnTo)}`);
    throw new Error("Sign in required");
  }
  return state;
}

export function safeReturnTo(value) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/devices.html";
}

export function html(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}

export function formatBytes(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return "—";
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB", "PB"];
  let size = n / 1024, i = 0;
  while (size >= 1024 && i < units.length - 1) { size /= 1024; i++; }
  return `${size.toFixed(size >= 100 ? 0 : 1)} ${units[i]}`;
}

export function apiError(text, fallback = "The NAS request failed") {
  const body = String(text || "").trim();
  return body.length > 360 ? `${body.slice(0, 360)}…` : (body || fallback);
}

export async function nasFetch(base, path, token, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  let response;
  try {
    response = await fetch(`${base.replace(/\/$/, "")}${path}`, {
      ...options,
      headers,
      mode: "cors",
      credentials: "omit"
    });
  } catch (error) {
    throw new Error("Could not reach this NAS. Check its HTTPS address, network/VPN connection and browser certificate trust.");
  }
  if (!response.ok) {
    const message = await response.text().catch(() => "");
    throw new Error(apiError(message, `NAS returned HTTP ${response.status}`));
  }
  const type = response.headers.get("content-type") || "";
  if (type.includes("application/json")) return response.json();
  return response;
}

export async function connectNAS(endpoint, nasId, password) {
  const parsed = new URL(endpoint);
  if (parsed.protocol !== "https:") throw new Error("Use an HTTPS NAS address.");
  const base = parsed.origin;
  let health;
  try {
    const response = await fetch(`${base}/api/health`, { mode: "cors", credentials: "omit", cache: "no-store" });
    if (!response.ok) throw new Error(`NAS health check returned ${response.status}`);
    health = await response.json();
  } catch (error) {
    if (error instanceof TypeError) throw new Error("The NAS did not answer the browser. Confirm the HTTPS address is reachable and trust its certificate in this browser first.");
    throw error;
  }
  if (String(health.nas_id || "").toUpperCase() !== String(nasId || "").trim().toUpperCase()) {
    throw new Error("The NAS ID does not match the device at this address.");
  }
  const response = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    mode: "cors",
    credentials: "omit",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password })
  });
  if (!response.ok) throw new Error(apiError(await response.text(), "NAS sign-in failed"));
  const session = await response.json();
  if (!session.token || !session.expires_at) throw new Error("The NAS did not return a valid browser session.");
  return { base, health, session };
}

export function storeNASSession(nasId, base, session) {
  sessionStorage.setItem(`ternos:nas:${nasId}`, JSON.stringify({
    endpoint: base,
    token: session.token,
    expiresAt: new Date(session.expires_at).getTime()
  }));
}

export function readNASSession(nasId) {
  try {
    const value = JSON.parse(sessionStorage.getItem(`ternos:nas:${nasId}`) || "null");
    if (!value || !value.token || value.expiresAt <= Date.now()) {
      sessionStorage.removeItem(`ternos:nas:${nasId}`);
      return null;
    }
    return value;
  } catch {
    sessionStorage.removeItem(`ternos:nas:${nasId}`);
    return null;
  }
}

export async function revokeNASSession(nasId) {
  const key = `ternos:nas:${nasId}`;
  try {
    const session = JSON.parse(sessionStorage.getItem(key) || "null");
    if (session?.endpoint && session?.token) {
      await fetch(`${session.endpoint.replace(/\/$/, "")}/api/auth/logout`, {
        method: "POST",
        mode: "cors",
        credentials: "omit",
        headers: { Authorization: `Bearer ${session.token}` }
      });
    }
  } catch { /* local token is removed even when the NAS is offline */ }
  sessionStorage.removeItem(key);
}

export async function signOut() {
  const keys = Object.keys(sessionStorage).filter((key) => key.startsWith("ternos:nas:"));
  await Promise.allSettled(keys.map((key) => revokeNASSession(key.slice("ternos:nas:".length))));
  try { await logout("/"); } catch { location.assign("/"); }
}
