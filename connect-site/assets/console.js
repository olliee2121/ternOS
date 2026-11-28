import { getItemById, patchItemFields, removeItem } from "/js/wix/items.js";
import { requireMember, connectNAS, storeNASSession, readNASSession, revokeNASSession, nasFetch, formatBytes, html, signOut } from "/assets/common.js";
import { isoCatalog } from "/assets/catalog.js";

const $ = (id) => document.getElementById(id);
const collection = "TernDevices";
const recordId = new URLSearchParams(location.search).get("id");
let device = null;
let connection = null;
let currentPath = "";
let currentTab = "overview";

function setStatus(text, kind = "") {
  const el = $("connectionStatus"); el.innerHTML = `<i></i>${html(text)}`;
  el.className = `status-pill ${kind}`;
  $("deviceTop").textContent = text;
}
function showMessage(id, text, kind = "") {
  const el = $(id); if (!el) return;
  el.textContent = text; el.className = `form-message ${kind}`;
}
function bytes(n) { return formatBytes(Number(n || 0)); }
function jsonBody(value) { return JSON.stringify(value); }
async function api(path, options = {}) {
  if (!connection) throw new Error("This NAS is not connected.");
  return nasFetch(connection.endpoint, path, connection.token, options);
}
function switchTab(name) {
  currentTab = name;
  document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".console-tab").forEach((panel) => panel.classList.toggle("hidden", panel.id !== `tab-${name}`));
  if (name === "files") loadFiles();
  if (name === "vms") { loadVMs(); loadISOs(); }
  if (name === "isos") renderCatalog();
  if (name === "apps") loadApps();
  if (name === "settings") loadServices();
}

async function loadStatus() {
  const status = await api("/api/status");
  const mem = status.memory || {};
  const total = Number(mem.MemTotal || 0), available = Number(mem.MemAvailable || 0);
  const used = Math.max(0, total - available);
  $("metricMemory").textContent = total ? `${bytes(used)} / ${bytes(total)}` : "—";
  $("metricMemorySub").textContent = total ? `${Math.round(used / total * 100)}% in use` : "Memory data unavailable";
  const storage = status.storage || {};
  $("metricStorage").textContent = bytes(storage.free_bytes);
  $("metricStorageSub").textContent = `${bytes(storage.total_bytes)} total`;
  $("metricContainers").textContent = String(status.containers ?? "—");
  $("metricVMs").textContent = String(status.vms ?? "—");
  $("metricKVM").textContent = status.kvm ? "KVM acceleration available" : "Software emulation only";
  $("nasVersion").textContent = `GO ${status.go_version || ""}`;
  $("statusLines").innerHTML = `
    <div><span>Hostname</span><b>${html(status.hostname || "ternos")}</b></div>
    <div><span>Uptime</span><b>${Math.floor(Number(status.uptime_seconds || 0) / 3600)} hours</b></div>
    <div><span>Persistent data disk</span><b>${status.persistent_data ? "Mounted" : "Not detected"}</b></div>
    <div><span>QEMU acceleration</span><b>${status.kvm ? "KVM" : "TCG fallback"}</b></div>`;
  setStatus("Connected", "connected");
  patchItemFields(collection, device._id, { lastSeenAt: new Date() }).catch(() => {});
  return status;
}

function renderFileItems(items) {
  const root = $("fileList"); root.replaceChildren();
  if (currentPath) {
    const up = document.createElement("button"); up.className = "file-row folder"; up.textContent = "↰  ..";
    up.addEventListener("click", () => { currentPath = currentPath.split("/").slice(0, -1).join("/"); loadFiles(); }); root.append(up);
  }
  if (!items.length && !currentPath) { root.innerHTML = "<div class='empty-state'><b>This share is empty</b><p>Upload a file from this computer or import one from a public URL.</p></div>"; return; }
  items.forEach((item) => {
    const row = document.createElement("div"); row.className = "file-row";
    const details = document.createElement("div"); details.className = "file-row-details";
    const icon = document.createElement("span"); icon.className = "file-icon"; icon.textContent = item.is_dir ? "▰" : "▧";
    const name = document.createElement("b"); name.textContent = item.name;
    const meta = document.createElement("small"); meta.textContent = item.is_dir ? "Folder" : `${bytes(item.size)} · ${item.modified ? new Date(item.modified).toLocaleString() : ""}`;
    details.append(icon, name, meta);
    if (item.is_dir) details.addEventListener("click", () => { currentPath = [currentPath, item.name].filter(Boolean).join("/"); loadFiles(); });
    const actions = document.createElement("div"); actions.className = "file-row-actions";
    if (!item.is_dir) {
      const download = document.createElement("button"); download.className = "text-button"; download.textContent = "Download";
      download.addEventListener("click", () => downloadFile([currentPath, item.name].filter(Boolean).join("/")));
      actions.append(download);
    }
    const remove = document.createElement("button"); remove.className = "text-button danger-text"; remove.textContent = "Delete";
    remove.addEventListener("click", async () => {
      if (!confirm(`Delete ${item.name}?`)) return;
      try { await api("/api/files/delete", { method: "POST", body: jsonBody({ path: [currentPath, item.name].filter(Boolean).join("/") }) }); await loadFiles(); }
      catch (error) { showMessage("fileMessage", error.message, "error"); }
    }); actions.append(remove); row.append(details, actions); root.append(row);
  });
}

async function loadFiles() {
  try {
    const data = await api(`/api/files/list?path=${encodeURIComponent(currentPath)}`);
    $("filePath").textContent = `/${currentPath}`;
    renderFileItems(data.items || []);
  } catch (error) { $("fileList").textContent = error.message; }
}

async function downloadFile(path) {
  try {
    const response = await api(`/api/files/download?path=${encodeURIComponent(path)}`);
    const blob = await response.blob();
    const objectURL = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = objectURL; link.download = path.split("/").pop() || "download"; link.click();
    setTimeout(() => URL.revokeObjectURL(objectURL), 10000);
  } catch (error) { showMessage("fileMessage", error.message, "error"); }
}

function xhrUpload(path, file, messageId, fieldName = "file") {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${connection.endpoint}${path}`);
    xhr.setRequestHeader("Authorization", `Bearer ${connection.token}`);
    xhr.withCredentials = false;
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) showMessage(messageId, `Uploading ${file.name}: ${Math.round(event.loaded / event.total * 100)}%`);
    });
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        let data = {}; try { data = JSON.parse(xhr.responseText || "{}"); } catch {}
        resolve(data);
      } else reject(new Error(xhr.responseText || `Upload returned HTTP ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("Upload network error. Check the NAS connection."));
    xhr.onabort = () => reject(new Error("Upload cancelled."));
    const body = new FormData(); body.append(fieldName, file, file.name); xhr.send(body);
  });
}

async function loadVMs() {
  try {
    const data = await api("/api/vms");
    const root = $("vmList"); root.replaceChildren();
    if (!data.vms?.length) { root.innerHTML = "<div class='empty-state'><b>No virtual machines yet</b><p>Create a guest after adding an installer ISO.</p></div>"; }
    (data.vms || []).forEach((vm) => {
      const row = document.createElement("div"); row.className = "device-card compact";
      const heading = document.createElement("div"); heading.className = "device-card-top";
      const icon = document.createElement("span"); icon.className = "device-icon"; icon.textContent = "◫";
      const title = document.createElement("div"); title.className = "device-title";
      const name = document.createElement("b"); name.textContent = vm.name || vm.id;
      const meta = document.createElement("small"); meta.textContent = `${vm.memory_mb || "?"} MiB · ${vm.cpus || "?"} CPU · ${vm.disk_gb || "?"} GiB`;
      title.append(name, meta); heading.append(icon, title);
      const state = document.createElement("span"); state.className = `tag ${vm.running ? "tag-green" : ""}`; state.textContent = vm.running ? "RUNNING" : "STOPPED";
      const actions = document.createElement("div"); actions.className = "device-actions";
      const action = document.createElement("button"); action.className = "button small " + (vm.running ? "subtle" : "primary"); action.textContent = vm.running ? "Stop" : "Start";
      action.addEventListener("click", async () => {
        action.disabled = true;
        try { await api(vm.running ? "/api/vms/stop" : "/api/vms/start", { method: "POST", body: jsonBody({ id: vm.id }) }); await loadVMs(); await loadStatus(); }
        catch (error) { alert(error.message || String(error)); action.disabled = false; }
      });
      actions.append(action); row.append(heading, state, actions); root.append(row);
    });
    const acceleration = $("metricKVM");
    if (!data.kvm) acceleration.textContent = "KVM unavailable: VM software emulation";
  } catch (error) { $("vmList").textContent = error.message; }
}

async function loadISOs() {
  try {
    const data = await api("/api/isos");
    const items = data.items || [];
    const select = $("vmISO"); const selected = select.value;
    select.replaceChildren(new Option("No installer ISO", ""));
    items.forEach((iso) => select.add(new Option(`${iso.name} · ${bytes(iso.size)}`, iso.name)));
    if (items.some((item) => item.name === selected)) select.value = selected;
    const root = $("isoInventory"); root.replaceChildren();
    if (!items.length) { root.innerHTML = "<p class='muted'>No installer ISOs stored on this NAS yet.</p>"; return; }
    items.forEach((item) => { const chip = document.createElement("div"); chip.className = "iso-item"; const name = document.createElement("b"); name.textContent = item.name; const size = document.createElement("small"); size.textContent = bytes(item.size); chip.append(name, size); root.append(chip); });
  } catch (error) { $("isoInventory").textContent = error.message; }
}

function renderCatalog() {
  const query = $("catalogSearch").value.trim().toLowerCase();
  const category = $("catalogCategory").value;
  const list = isoCatalog.filter((item) => (category === "all" || item.category === category) &&
    [item.name, item.family, item.description, item.version].join(" ").toLowerCase().includes(query));
  const root = $("catalogList"); root.replaceChildren();
  if (!list.length) { root.innerHTML = "<p class='muted'>No matching operating systems.</p>"; return; }
  list.forEach((item) => {
    const card = document.createElement("article"); card.className = "catalog-card";
    const meta = document.createElement("div"); meta.className = "catalog-meta";
    const categoryLabel = document.createElement("span"); categoryLabel.className = "tag"; categoryLabel.textContent = item.category;
    const version = document.createElement("small"); version.textContent = `${item.version} · ${item.size}`; meta.append(categoryLabel, version);
    const title = document.createElement("h3"); title.textContent = item.name;
    const desc = document.createElement("p"); desc.textContent = item.description;
    const links = document.createElement("div"); links.className = "catalog-actions";
    const source = document.createElement("a"); source.className = "text-link"; source.href = item.sourceUrl; source.target = "_blank"; source.rel = "noopener noreferrer"; source.textContent = "Official download page ↗"; links.append(source);
    if (item.directUrl) {
      const direct = document.createElement("button"); direct.className = "button primary small"; direct.textContent = "Download to NAS";
      direct.addEventListener("click", async () => {
        if (!confirm(`Download ${item.name} directly to this NAS? This can use several gigabytes of storage and bandwidth.`)) return;
        direct.disabled = true; showMessage("catalogMessage", `Downloading ${item.name} to the NAS…`);
        try {
          const result = await api("/api/isos/import-url", { method: "POST", body: jsonBody({ url: item.directUrl }) });
          showMessage("catalogMessage", `Saved ${result.name} (${bytes(result.size)}).`, "success"); await loadISOs();
        } catch (error) { showMessage("catalogMessage", error.message, "error"); }
        finally { direct.disabled = false; }
      }); links.append(direct);
    } else {
      const copy = document.createElement("button"); copy.className = "button subtle small"; copy.textContent = "Paste download URL";
      copy.addEventListener("click", () => { $("catalogURLForm").elements.url.focus(); window.open(item.sourceUrl, "_blank", "noopener"); }); links.append(copy);
    }
    card.append(meta, title, desc, links);
    if (item.sha256) { const checksum = document.createElement("small"); checksum.className = "checksum"; checksum.textContent = `Published SHA-256: ${item.sha256}`; card.append(checksum); }
    root.append(card);
  });
}

async function loadApps() {
  try {
    const data = await api("/api/apps"); const root = $("appList"); root.replaceChildren();
    const items = data.containers || [];
    if (!items.length) { root.innerHTML = "<div class='empty-state'><b>No containers found</b><p>Deploy a Compose stack or pull an OCI image to begin.</p></div>"; return; }
    items.forEach((item) => {
      const row = document.createElement("div"); row.className = "device-card compact";
      const title = document.createElement("div"); title.className = "device-title";
      const name = document.createElement("b"); name.textContent = (item.Names || []).join(", ") || item.Id;
      const meta = document.createElement("small"); meta.textContent = `${item.Image || "Unknown image"} · ${item.Status || item.State || "Unknown"}`;
      title.append(name, meta); row.append(title); root.append(row);
    });
  } catch (error) { $("appList").textContent = error.message; }
}

async function searchRegistry() {
  const term = $("registryQuery").value.trim();
  if (!term) return;
  const root = $("registryResults"); root.textContent = "Searching Docker Hub…";
  try {
    const data = await api(`/api/registry/search?q=${encodeURIComponent(term)}`);
    root.replaceChildren();
    (data.results || []).forEach((item) => {
      const row = document.createElement("div"); row.className = "registry-row";
      const info = document.createElement("div"); const title = document.createElement("b"); title.textContent = item.repo_name || item.name;
      const desc = document.createElement("small"); desc.textContent = item.short_description || ""; info.append(title, desc);
      const pull = document.createElement("button"); pull.className = "button subtle small"; pull.textContent = "Pull";
      pull.addEventListener("click", async () => {
        const image = item.repo_name || item.name;
        try { await api("/api/docker/pull", { method: "POST", body: jsonBody({ image }) }); showMessage("pullMessage", `Pulled ${image}.`, "success"); await loadApps(); }
        catch (error) { showMessage("pullMessage", error.message, "error"); }
      }); row.append(info, pull); root.append(row);
    });
    if (!data.results?.length) root.textContent = "No images found.";
  } catch (error) { root.textContent = error.message; }
}

async function loadServices() {
  try {
    const data = await api("/api/services"); const root = $("serviceList"); root.replaceChildren();
    const items = [
      ["docker", "Docker Engine", "Containers and Compose applications"],
      ["smb", "SMB file sharing", "Windows, macOS and Linux file-manager access"],
      ["ssh", "SSH / SFTP", "Key-authenticated remote shell and transfers"]
    ];
    items.forEach(([key, title, desc]) => {
      const row = document.createElement("div"); row.className = "service-row";
      const label = document.createElement("div"); const name = document.createElement("b"); name.textContent = title; const small = document.createElement("small"); small.textContent = desc; label.append(name, small);
      const toggle = document.createElement("input"); toggle.type = "checkbox"; toggle.checked = !!data.services?.[key];
      toggle.addEventListener("change", async () => {
        toggle.disabled = true;
        try { await api("/api/services", { method: "POST", body: jsonBody({ service: key, enabled: toggle.checked }) }); showMessage("serviceMessage", `${title} updated.`, "success"); }
        catch (error) { toggle.checked = !toggle.checked; showMessage("serviceMessage", error.message, "error"); }
        finally { toggle.disabled = false; }
      }); row.append(label, toggle); root.append(row);
    });
  } catch (error) { $("serviceList").textContent = error.message; }
}

async function showLowPowerState() {
  const state = await api("/api/power/ultra-low");
  const active = !!state.enabled;
  $("lowPowerOverlay").classList.toggle("hidden", !active);
  $("enterUltraLowPower").disabled = active;
  $("enterUltraLowPower").textContent = active ? "Ultra-low-power mode active" : "Enter ultra-low-power mode";
  if (active) setStatus("Ultra-low-power mode", "connected");
  return active;
}

async function enterUltraLowPower() {
  if (!confirm("Enter ultra-low-power mode? Running VMs must stop cleanly. Previously active Docker, SMB and SSH services will be paused.")) return;
  const button = $("enterUltraLowPower");
  button.disabled = true;
  showMessage("nasLoginMessage", "");
  try {
    const result = await api("/api/power/ultra-low", { method: "POST", body: jsonBody({ action: "enter" }) });
    $("lowPowerOverlay").classList.remove("hidden");
    button.textContent = "Ultra-low-power mode active";
    setStatus("Ultra-low-power mode", "connected");
    showMessage("serviceMessage", result.message || "Ultra-low-power mode enabled.", "success");
  } catch (error) {
    alert(error.message || String(error));
    button.disabled = false;
  }
}

async function quitUltraLowPower() {
  const button = $("quitUltraLowPower");
  button.disabled = true;
  button.textContent = "Waking NAS…";
  try {
    const result = await api("/api/power/ultra-low", { method: "POST", body: jsonBody({ action: "exit" }) });
    $("lowPowerOverlay").classList.add("hidden");
    $("enterUltraLowPower").disabled = false;
    $("enterUltraLowPower").textContent = "Enter ultra-low-power mode";
    await loadStatus();
    if (currentTab === "apps") await loadApps();
    if (currentTab === "vms") await loadVMs();
    if (currentTab === "files") await loadFiles();
    if (currentTab === "settings") await loadServices();
    showMessage("serviceMessage", result.message || "Ultra-low-power mode ended.", "success");
  } catch (error) {
    alert(`Could not leave ultra-low-power mode: ${error.message}`);
  } finally {
    button.disabled = false;
    button.textContent = "Quit ultra-low-power mode";
  }
}

async function startConsole() {
  const member = await requireMember();
  if (!recordId) throw new Error("No NAS device was selected.");
  device = await getItemById(collection, recordId);
  if (!device) throw new Error("This NAS is not in your device list.");
  const endpoint = new URL(device.endpoint).origin;
  $("deviceTitle").textContent = device.name || "TernOS NAS";
  $("deviceSubtitle").textContent = `${device.nasId} · ${endpoint}`;
  $("consoleNasId").textContent = device.nasId;
  $("consoleEndpoint").textContent = endpoint;
  $("deviceTop").textContent = device.name || device.nasId;
  $("disconnectButton").addEventListener("click", async () => { await revokeNASSession(device.nasId); location.assign("/devices.html"); });
  $("removeDevice").addEventListener("click", async () => {
    if (!confirm("Remove this NAS from your TernOS Connect account? The NAS itself is not changed.")) return;
    await removeItem(collection, device._id); await revokeNASSession(device.nasId); location.assign("/devices.html");
  });
  connection = readNASSession(device.nasId);
  if (connection && connection.endpoint !== endpoint) connection = null;
  if (connection) {
    connection = { endpoint, token: connection.token };
    try { await loadStatus(); $("consoleContent").classList.remove("hidden"); await showLowPowerState(); }
    catch { connection = null; }
  }
  if (!connection) {
    $("loginGate").classList.remove("hidden");
    setStatus("Not connected", "offline");
  }
}

$("nasLoginForm").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = event.currentTarget; const button = form.querySelector("button");
  button.disabled = true; showMessage("nasLoginMessage", "Signing in to the NAS…");
  try {
    const result = await connectNAS(device.endpoint, device.nasId, String(new FormData(form).get("password")));
    storeNASSession(device.nasId, result.base, result.session);
    connection = { endpoint: result.base, token: result.session.token };
    form.elements.password.value = "";
    await loadStatus();
    $("loginGate").classList.add("hidden"); $("consoleContent").classList.remove("hidden");
    switchTab("overview");
    await showLowPowerState();
  } catch (error) { showMessage("nasLoginMessage", error.message, "error"); }
  finally { button.disabled = false; }
});

document.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => switchTab(button.dataset.tab)));
$("refreshAll").addEventListener("click", () => loadStatus().then(() => { if (currentTab === "files") loadFiles(); if (currentTab === "vms") loadVMs(); if (currentTab === "isos") loadISOs(); if (currentTab === "apps") loadApps(); }).catch((e) => setStatus(e.message, "offline")));
$("reloadFiles").addEventListener("click", loadFiles);
$("reloadVMs").addEventListener("click", loadVMs);
$("reloadApps").addEventListener("click", loadApps);
$("newFolder").addEventListener("click", async () => {
  const name = prompt("New folder name"); if (!name) return;
  try { await api("/api/files/mkdir", { method: "POST", body: jsonBody({ path: [currentPath, name].filter(Boolean).join("/") }) }); await loadFiles(); }
  catch (error) { showMessage("fileMessage", error.message, "error"); }
});
$("fileUpload").addEventListener("change", async (event) => {
  for (const file of Array.from(event.target.files || [])) {
    try { await xhrUpload(`/api/files/upload?path=${encodeURIComponent(currentPath)}`, file, "fileMessage"); }
    catch (error) { showMessage("fileMessage", error.message, "error"); break; }
  }
  event.target.value = ""; await loadFiles();
});
$("importFileURL").addEventListener("click", async () => {
  const url = $("fileImportURL").value.trim(); if (!url) return;
  try {
    const result = await api(`/api/files/import-url?path=${encodeURIComponent(currentPath)}`, { method: "POST", body: jsonBody({ url }) });
    showMessage("fileMessage", `Imported ${result.name} (${bytes(result.size)}).`, "success"); await loadFiles();
  } catch (error) { showMessage("fileMessage", error.message, "error"); }
});
$("isoUpload").addEventListener("change", async (event) => {
  const file = event.target.files?.[0]; if (!file) return;
  try { const result = await xhrUpload("/api/isos/upload", file, "isoUploadMessage"); showMessage("isoUploadMessage", `Uploaded ${result.name || file.name}.`, "success"); await loadISOs(); }
  catch (error) { showMessage("isoUploadMessage", error.message, "error"); }
  finally { event.target.value = ""; }
});
$("isoUrlForm").addEventListener("submit", async (event) => {
  event.preventDefault(); const data = new FormData(event.currentTarget);
  try { const result = await api("/api/isos/import-url", { method: "POST", body: jsonBody({ url: data.get("url"), name: data.get("name") }) }); showMessage("isoURLMessage", `Saved ${result.name} (${bytes(result.size)}).`, "success"); event.currentTarget.reset(); await loadISOs(); }
  catch (error) { showMessage("isoURLMessage", error.message, "error"); }
});
$("createVMForm").addEventListener("submit", async (event) => {
  event.preventDefault(); const data = new FormData(event.currentTarget);
  const body = { name: data.get("name"), memory_mb: Number(data.get("memory_mb")), cpus: Number(data.get("cpus")), disk_gb: Number(data.get("disk_gb")), iso: data.get("iso") };
  try { await api("/api/vms/create", { method: "POST", body: jsonBody(body) }); showMessage("isoUploadMessage", "Virtual machine disk created.", "success"); await loadVMs(); await loadStatus(); }
  catch (error) { showMessage("isoUploadMessage", error.message, "error"); }
});
$("catalogSearch").addEventListener("input", renderCatalog);
$("catalogCategory").addEventListener("change", renderCatalog);
$("catalogURLForm").addEventListener("submit", async (event) => {
  event.preventDefault(); const data = new FormData(event.currentTarget);
  try { const result = await api("/api/isos/import-url", { method: "POST", body: jsonBody({ url: data.get("url"), name: data.get("name") }) }); showMessage("catalogMessage", `Saved ${result.name} (${bytes(result.size)}).`, "success"); event.currentTarget.reset(); await loadISOs(); }
  catch (error) { showMessage("catalogMessage", error.message, "error"); }
});
$("registrySearch").addEventListener("click", searchRegistry);
$("registryQuery").addEventListener("keydown", (event) => { if (event.key === "Enter") searchRegistry(); });
$("pullForm").addEventListener("submit", async (event) => {
  event.preventDefault(); const image = new FormData(event.currentTarget).get("image");
  try { const result = await api("/api/docker/pull", { method: "POST", body: jsonBody({ image }) }); showMessage("pullMessage", result.output || `Pulled ${image}.`, "success"); await loadApps(); }
  catch (error) { showMessage("pullMessage", error.message, "error"); }
});
$("composeUpload").addEventListener("change", async (event) => {
  const file = event.target.files?.[0]; if (!file) return;
  try {
    if (file.size > 512 * 1024) throw new Error("Compose file exceeds 512 KiB.");
    $("composeText").value = await file.text();
    const name = file.name.replace(/\.(ya?ml)$/i, "").replace(/[^a-zA-Z0-9_.-]/g, "-").slice(0, 48);
    if (name && !$("composeForm").elements.name.value) $("composeForm").elements.name.value = name;
    showMessage("composeOutput", `Loaded ${file.name}. Review it before deployment.`, "success");
  } catch (error) { showMessage("composeOutput", error.message, "error"); }
  event.target.value = "";
});
$("composeForm").addEventListener("submit", async (event) => {
  event.preventDefault(); const data = new FormData(event.currentTarget);
  $("composeOutput").classList.remove("hidden"); $("composeOutput").textContent = "Deploying Compose stack…";
  try { const result = await api("/api/apps/up", { method: "POST", body: jsonBody({ name: data.get("name"), compose: data.get("compose") }) }); $("composeOutput").textContent = result.output || "Compose stack deployed."; await loadApps(); await loadStatus(); }
  catch (error) { $("composeOutput").textContent = error.message; }
});
$("enterUltraLowPower").addEventListener("click", enterUltraLowPower);
$("quitUltraLowPower").addEventListener("click", quitUltraLowPower);
$("showLogs").addEventListener("click", async () => {
  try { const result = await api("/api/logs"); $("systemLogs").classList.remove("hidden"); $("systemLogs").textContent = result.log || "No logs returned."; }
  catch (error) { $("systemLogs").classList.remove("hidden"); $("systemLogs").textContent = error.message; }
});
$("rebootNAS").addEventListener("click", async () => {
  if (!confirm("Reboot this NAS? Running containers and VMs may be interrupted.")) return;
  try { await api("/api/power", { method: "POST", body: jsonBody({ action: "reboot" }) }); setStatus("Reboot requested", "offline"); }
  catch (error) { alert(error.message || String(error)); }
});
$("shutdownNAS").addEventListener("click", async () => {
  if (!confirm("Shut down this NAS? Running containers and VMs will stop.")) return;
  try { await api("/api/power", { method: "POST", body: jsonBody({ action: "poweroff" }) }); setStatus("Shutdown requested", "offline"); }
  catch (error) { alert(error.message || String(error)); }
});

try {
  await startConsole();
  if (connection) { $("consoleContent").classList.remove("hidden"); await loadISOs(); await showLowPowerState(); }
} catch (error) {
  if (error.message !== "Sign in required") { setStatus(error.message, "offline"); $("deviceSubtitle").textContent = error.message; }
}

setInterval(() => {
  if (connection && !$("loginGate").classList.contains("hidden")) return;
  if (connection) showLowPowerState().catch(() => {});
}, 12000);
