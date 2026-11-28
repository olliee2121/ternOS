import { queryItems, insertItem, patchItemFields, removeItem } from "/js/wix/items.js";
import { requireMember, connectNAS, storeNASSession, readNASSession, revokeNASSession, signOut, html } from "/assets/common.js";

const $ = (id) => document.getElementById(id);
const collection = "TernDevices";
let devices = [];

function message(text, kind = "") {
  $("pairMessage").textContent = text;
  $("pairMessage").className = `form-message ${kind}`;
}
function renderDevices() {
  const root = $("deviceList");
  root.replaceChildren();
  if (!devices.length) {
    const empty = document.createElement("div"); empty.className = "empty-state";
    empty.innerHTML = "<span class='empty-icon'>▣</span><b>No NAS devices paired yet</b><p>Add the HTTPS address and NAS ID printed by your TernOS appliance.</p>";
    root.append(empty); return;
  }
  devices.forEach((device) => {
    const row = document.createElement("article"); row.className = "device-card";
    const top = document.createElement("div"); top.className = "device-card-top";
    const icon = document.createElement("span"); icon.className = "device-icon"; icon.textContent = "▣";
    const title = document.createElement("div"); title.className = "device-title";
    const name = document.createElement("b"); name.textContent = device.name || "TernOS NAS";
    const id = document.createElement("small"); id.textContent = device.nasId || "";
    title.append(name, id); top.append(icon, title);
    const url = document.createElement("p"); url.className = "device-endpoint"; url.textContent = device.endpoint || "";
    const actions = document.createElement("div"); actions.className = "device-actions";
    const connect = document.createElement("button"); connect.className = "button primary small"; connect.textContent = "Connect";
    connect.addEventListener("click", () => connectSaved(device));
    const forget = document.createElement("button"); forget.className = "button subtle small"; forget.textContent = "Remove";
    forget.addEventListener("click", async () => {
      if (!confirm(`Remove ${device.name || device.nasId} from this account? This does not change the NAS.`)) return;
      forget.disabled = true;
      try { await removeItem(collection, device._id); await revokeNASSession(device.nasId); await loadDevices(); }
      catch (error) { alert(error.message || String(error)); forget.disabled = false; }
    });
    actions.append(connect, forget); row.append(top, url, actions); root.append(row);
  });
}

async function loadDevices() {
  $("deviceList").textContent = "Loading your private device list…";
  const result = await queryItems(collection, { limit: 100 });
  devices = result.items || [];
  renderDevices();
}

async function connectSaved(device) {
  try {
    const endpoint = new URL(device.endpoint).origin;
    let session = readNASSession(device.nasId);
    if (!session || session.endpoint !== endpoint) {
      const password = prompt(`Enter the administrator password for ${device.name || device.nasId}. It will not be saved.`);
      if (password === null) return;
      const result = await connectNAS(endpoint, device.nasId, password);
      session = result.session;
      storeNASSession(device.nasId, endpoint, session);
    }
    await patchItemFields(collection, device._id, { lastSeenAt: new Date(), deviceVersion: "TernOS" });
    location.assign(`/console.html?id=${encodeURIComponent(device._id)}`);
  } catch (error) { alert(error.message || String(error)); }
}

$("pairForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const name = String(data.get("name") || "").trim();
  const endpointText = String(data.get("endpoint") || "").trim();
  const nasId = String(data.get("nasId") || "").trim().toUpperCase();
  const password = String(data.get("password") || "");
  const button = $("pairButton"); button.disabled = true;
  message("Checking the NAS identity and signing in…");
  try {
    const connected = await connectNAS(endpointText, nasId, password);
    const existing = devices.find((device) => String(device.nasId).toUpperCase() === nasId);
    const record = {
      nasId,
      name,
      endpoint: connected.base,
      pairedAt: new Date(),
      lastSeenAt: new Date(),
      deviceVersion: String(connected.health.version || "unknown")
    };
    let saved;
    if (existing) {
      await patchItemFields(collection, existing._id, record);
      saved = existing;
    } else {
      saved = await insertItem(collection, record);
    }
    storeNASSession(nasId, connected.base, connected.session);
    message("NAS identity verified. Device paired to your account.", "success");
    form.elements.password.value = "";
    await loadDevices();
    const target = devices.find((device) => String(device.nasId).toUpperCase() === nasId) || saved;
    if (target?._id) location.assign(`/console.html?id=${encodeURIComponent(target._id)}`);
  } catch (error) {
    message(error.message || String(error), "error");
  } finally { button.disabled = false; }
});

$("refreshDevices").addEventListener("click", () => loadDevices().catch((e) => message(e.message, "error")));
$("logoutButton").addEventListener("click", signOut);

try {
  const member = await requireMember();
  $("memberName").textContent = member.member?.displayName || "Signed in";
  await loadDevices();
} catch (error) {
  if (error.message !== "Sign in required") message(error.message, "error");
}
