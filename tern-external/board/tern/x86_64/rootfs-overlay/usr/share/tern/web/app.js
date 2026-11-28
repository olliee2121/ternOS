(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const state = { path: '', status: null, toastTimer: null };
  const titles = { overview: 'Overview', apps: 'Applications', vms: 'Virtual machines', files: 'Files & storage', settings: 'Settings' };
  async function api(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const res = await fetch(path, { credentials: 'same-origin', ...options, headers });
    const type = res.headers.get('content-type') || '';
    const data = type.includes('application/json') ? await res.json() : await res.text();
    if (!res.ok) throw new Error(typeof data === 'string' ? data : (data.error || JSON.stringify(data)));
    return data;
  }
  function toast(message) {
    const node = $('toast'); node.textContent = message; node.classList.add('show');
    clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => node.classList.remove('show'), 2800);
  }
  function bytes(n) {
    if (!Number.isFinite(n)) return '—';
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']; let i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${n.toFixed(i > 1 ? 1 : 0)} ${units[i]}`;
  }
  function humanTime(seconds) {
    const d = Math.floor(seconds / 86400), h = Math.floor(seconds % 86400 / 3600), m = Math.floor(seconds % 3600 / 60);
    return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
  }
  function showView(name) {
    if (!titles[name]) return;
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${name}`));
    document.querySelectorAll('.nav-link[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === name));
    $('pageTitle').textContent = titles[name]; $('crumb').textContent = `SYSTEM / ${name.toUpperCase()}`;
    if (name === 'apps') loadApps(); if (name === 'vms') { loadVMs(); loadISOs(); } if (name === 'files') loadFiles(); if (name === 'settings') loadServices();
  }
  function showLogin() { $('loginScreen').classList.remove('hidden'); $('appShell').classList.add('hidden'); }
  function showApp() { $('loginScreen').classList.add('hidden'); $('appShell').classList.remove('hidden'); refreshStatus(); }
  async function checkSession() {
    try { const r = await api('/api/auth/me'); if (r.authenticated) showApp(); else showLogin(); }
    catch (_) { showLogin(); }
  }
  async function refreshStatus() {
    try {
      const s = await api('/api/status'); state.status = s; $('hostName').textContent = s.hostname; $('detailHost').textContent = s.hostname;
      $('detailRuntime').textContent = s.go_version; $('detailUptime').textContent = humanTime(s.uptime_seconds); $('detailKvm').textContent = s.kvm ? 'Available' : 'Not detected';
      $('kvmDetail').textContent = s.kvm ? 'KVM acceleration available' : 'QEMU software fallback'; $('kvmTag').textContent = s.kvm ? 'KVM READY' : 'KVM NOT DETECTED';
      $('vmAcceleration').textContent = s.kvm ? 'KVM ACCELERATION' : 'SOFTWARE FALLBACK';
      const mem = s.memory || {}; const total = mem.MemTotal || 0; const available = mem.MemAvailable || 0; const used = Math.max(0, total - available);
      $('memoryValue').textContent = total ? `${Math.round(used / total * 100)}%` : '—'; $('memoryMeter').style.width = total ? `${Math.min(100, used / total * 100)}%` : '0%'; $('memoryDetail').textContent = `${bytes(used)} used of ${bytes(total)}`;
      const st = s.storage || {}; const usedStorage = Math.max(0, st.total_bytes - st.free_bytes);
      $('storageValue').textContent = bytes(st.free_bytes); $('storageMeter').style.width = st.total_bytes ? `${Math.min(100, usedStorage / st.total_bytes * 100)}%` : '0%'; $('storageDetail').textContent = `${bytes(usedStorage)} used · ${bytes(st.total_bytes)} total`;
      $('containerValue').textContent = s.containers; $('vmValue').textContent = s.vms; $('lastUpdated').textContent = `Updated ${new Date().toLocaleTimeString()}`; $('persistentWarning').classList.toggle('hidden', !!s.persistent_data);
    } catch (e) { toast(`Status update failed: ${e.message}`); }
  }
  async function loadApps() {
    try {
      const data = await api('/api/apps'); const list = $('containerList');
      if (!data.docker_available) { list.textContent = 'Docker tools are not installed in this image.'; return; }
      if (!data.containers.length) { list.textContent = 'No containers found. Start Docker Engine in Settings and deploy a Compose stack.'; list.className = 'empty-state'; return; }
      list.className = 'result-list'; list.replaceChildren();
      data.containers.forEach(c => {
        const row = document.createElement('div'); row.className = 'container-item';
        const left = document.createElement('div'); const strong = document.createElement('strong'); strong.textContent = (c.Names || [c.Id.slice(0, 12)]).join(', ').replace(/^\//, '');
        const small = document.createElement('small'); small.textContent = `${c.Image} · ${c.Status}`; left.append(strong, small);
        const actions = document.createElement('div'); actions.className = 'file-actions';
        const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = c.State.toUpperCase(); actions.append(tag);
        const project = c.Labels && c.Labels['com.docker.compose.project'];
        if (project) {
          const stop = document.createElement('button'); stop.textContent = 'Stop stack';
          stop.addEventListener('click', async () => {
            if (!confirm(`Stop and remove the Compose stack ${project}?`)) return;
            try { const result = await api('/api/apps/down', {method:'POST', body:JSON.stringify({name:project})}); toast(result.output || 'Compose stack stopped.'); loadApps(); refreshStatus(); }
            catch (e) { toast(`Could not stop stack: ${e.message}`); }
          });
          actions.append(stop);
        }
        row.append(left, actions); list.append(row);
      });
    } catch (e) { $('containerList').textContent = `Docker is not running or could not be reached: ${e.message}`; }
  }
  async function registrySearch() {
    const q = $('registryQuery').value.trim(); if (!q) return toast('Enter an image search term first.');
    $('registryResults').textContent = 'Searching Docker Hub…';
    try {
      const data = await api(`/api/registry/search?q=${encodeURIComponent(q)}`); const results = data.results || [];
      const box = $('registryResults'); box.replaceChildren();
      if (!results.length) { box.textContent = 'No registry results.'; return; }
      results.forEach(item => {
        const row = document.createElement('div'); row.className = 'registry-result'; const left = document.createElement('div');
        const title = document.createElement('strong'); title.textContent = item.repo_name || item.name || 'Unknown image';
        const desc = document.createElement('p'); desc.textContent = item.short_description || 'No description supplied.';
        const meta = document.createElement('small'); meta.textContent = `${item.star_count || 0} stars · ${item.is_official ? 'Official image' : 'Community image'}`;
        left.append(title, desc, meta); const use = document.createElement('button'); use.className = 'button subtle small'; use.textContent = 'Use image';
        use.addEventListener('click', () => { const image = (item.repo_name || item.name || '').replace(/^library\//, ''); $('composeText').value = `services:\n  ${image.split('/').pop().replace(/[^a-zA-Z0-9_-]/g, '-')}:\n    image: ${image}:latest\n    restart: unless-stopped\n`; $('appName').value = image.split('/').pop().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48); $('composeText').focus(); toast('Compose editor filled. Review ports and volumes before deploying.'); });
        row.append(left, use); box.append(row);
      });
    } catch (e) { $('registryResults').textContent = `Registry search failed: ${e.message}`; }
  }
  async function loadVMs() {
    try {
      const data = await api('/api/vms'); $('vmAcceleration').textContent = data.kvm ? 'KVM ACCELERATION' : 'SOFTWARE FALLBACK';
      const list = $('vmList'); list.replaceChildren();
      if (!data.vms.length) { list.className = 'empty-state'; list.textContent = 'No virtual machines yet. Create one to allocate its disk.'; return; }
      list.className = 'result-list';
      data.vms.forEach(vm => {
        const row = document.createElement('div'); row.className = 'vm-item'; const left = document.createElement('div');
        const title = document.createElement('strong'); title.textContent = vm.name || vm.id;
        const small = document.createElement('small'); small.textContent = `${vm.cpus} vCPU · ${vm.memory_mb} MiB RAM · ${vm.disk_gb} GiB disk`;
        left.append(title, small); const actions = document.createElement('div'); actions.className = 'file-actions';
        const act = document.createElement('button'); act.textContent = vm.running ? 'Stop' : 'Start'; act.addEventListener('click', () => vmAction(vm.id, vm.running ? 'stop' : 'start'));
        const stateTag = document.createElement('span'); stateTag.className = 'tag'; stateTag.textContent = vm.running ? 'RUNNING' : 'STOPPED'; actions.append(stateTag, act); row.append(left, actions); list.append(row);
      });
    } catch (e) { $('vmList').textContent = `Could not load VMs: ${e.message}`; }
  }
  async function vmAction(id, action) { try { await api(`/api/vms/${action}`, {method:'POST', body:JSON.stringify({id})}); toast(`VM ${action} request completed.`); loadVMs(); refreshStatus(); } catch(e) { toast(`VM ${action} failed: ${e.message}`); } }
  async function loadISOs() {
    try {
      const data = await api('/api/isos');
      const list = $('isoList'); list.replaceChildren();
      if (!data.items.length) { list.textContent = 'No installer ISOs uploaded yet.'; return; }
      data.items.forEach(item => {
        const row = document.createElement('div'); row.className = 'iso-row';
        const label = document.createElement('span'); label.textContent = `${item.name} · ${bytes(item.size)}`;
        const use = document.createElement('button'); use.className = 'button subtle small'; use.textContent = 'Select';
        use.addEventListener('click', () => { $('vmISO').value = item.name; toast(`Selected ${item.name}`); });
        row.append(label, use); list.append(row);
      });
    } catch (e) { $('isoList').textContent = `Could not list installer ISOs: ${e.message}`; }
  }
  async function loadFiles() {
    try {
      const data = await api(`/api/files/list?path=${encodeURIComponent(state.path)}`); $('filePath').textContent = `/${state.path}`;
      const list = $('fileList'); list.replaceChildren();
      if (state.path) { const up = document.createElement('button'); up.className = 'file-item dir'; up.innerHTML = '<span class="file-name"><span class="file-icon">↰</span><strong>..</strong></span>'; up.addEventListener('click', () => { state.path = state.path.split('/').slice(0,-1).join('/'); loadFiles(); }); list.append(up); }
      if (!data.items.length && !state.path) { list.textContent = 'The share is empty. Use TernOS Connect to upload from a computer, or create a folder here.'; return; }
      data.items.forEach(item => {
        const row = document.createElement('div'); row.className = `file-item ${item.is_dir ? 'dir' : ''}`; const left = document.createElement('div'); left.className = 'file-name';
        const icon = document.createElement('span'); icon.className = 'file-icon'; icon.textContent = item.is_dir ? '▰' : '▧';
        const meta = document.createElement('div'); const title = document.createElement('strong'); title.textContent = item.name; const small = document.createElement('small'); small.textContent = item.is_dir ? 'Folder' : `${bytes(item.size)} · ${new Date(item.modified).toLocaleString()}`;
        meta.append(title, small); left.append(icon, meta); if (item.is_dir) left.addEventListener('click', () => { state.path = [state.path,item.name].filter(Boolean).join('/'); loadFiles(); });
        const actions = document.createElement('div'); actions.className = 'file-actions';
        if (!item.is_dir) { const dl = document.createElement('button'); dl.textContent = 'Download'; dl.addEventListener('click', () => { window.location.href = `/api/files/download?path=${encodeURIComponent([state.path,item.name].filter(Boolean).join('/'))}`; }); actions.append(dl); }
        const del = document.createElement('button'); del.textContent = 'Delete'; del.addEventListener('click', async () => { if (!confirm(`Delete ${item.name}?`)) return; try { await api('/api/files/delete',{method:'POST',body:JSON.stringify({path:[state.path,item.name].filter(Boolean).join('/')})}); loadFiles(); } catch(e) { toast(e.message); } }); actions.append(del); row.append(left,actions); list.append(row);
      });
    } catch (e) { $('fileList').textContent = `Could not read the share: ${e.message}`; }
  }
  async function loadServices() {
    try { const d = await api('/api/services'); document.querySelectorAll('[data-service]').forEach(input => { input.checked = !!d.services[input.dataset.service]; }); }
    catch(e) { toast(`Could not read services: ${e.message}`); }
  }
  async function deployStack() {
    const name = $('appName').value.trim(), compose = $('composeText').value;
    $('appOutput').classList.remove('hidden'); $('appOutput').textContent = 'Deploying…';
    try { const d = await api('/api/apps/up',{method:'POST',body:JSON.stringify({name,compose})}); $('appOutput').textContent = d.output || 'Compose stack deployed.'; toast('Compose stack deployed.'); loadApps(); refreshStatus(); }
    catch(e) { $('appOutput').textContent = e.message; toast('Deployment failed. See output.'); }
  }
  function bind() {
    document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));
    document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => showView(b.dataset.go)));
    $('loginForm').addEventListener('submit', async e => {
      e.preventDefault(); $('loginError').textContent = '';
      try { await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ password: $('loginPassword').value }) }); $('loginPassword').value = ''; showApp(); }
      catch (err) { $('loginError').textContent = err.message; }
    });
    $('logoutButton').addEventListener('click', async () => {
      try { await api('/api/auth/logout', { method: 'POST', body: '{}' }); } catch (_) {}
      showLogin();
    });
    $('refreshButton').addEventListener('click', refreshStatus);
    $('reloadApps').addEventListener('click', loadApps);
    $('reloadVMs').addEventListener('click', loadVMs);
    $('reloadFiles').addEventListener('click', loadFiles);
    $('registrySearch').addEventListener('click', registrySearch);
    $('registryQuery').addEventListener('keydown', e => { if (e.key === 'Enter') registrySearch(); });
    $('pullButton').addEventListener('click', async () => {
      const image = $('pullImage').value.trim();
      if (!image) return toast('Enter an image name.');
      $('pullButton').disabled = true;
      try {
        const d = await api('/api/docker/pull', { method: 'POST', body: JSON.stringify({ image }) });
        toast('Image pull finished.'); $('appOutput').classList.remove('hidden'); $('appOutput').textContent = d.output;
      } catch (e) { toast(`Pull failed: ${e.message}`); }
      finally { $('pullButton').disabled = false; }
    });
    $('deployStack').addEventListener('click', deployStack);
    $('clearCompose').addEventListener('click', () => $('composeText').value = '');
    $('createVMForm').addEventListener('submit', async e => {
      e.preventDefault();
      const body = { name: $('vmName').value.trim(), memory_mb: Number($('vmMemory').value), cpus: Number($('vmCpus').value), disk_gb: Number($('vmDisk').value), iso: $('vmISO').value.trim() };
      try { await api('/api/vms/create', { method: 'POST', body: JSON.stringify(body) }); toast('VM disk created.'); loadVMs(); refreshStatus(); }
      catch (err) { toast(`VM creation failed: ${err.message}`); }
    });
    $('newFolder').addEventListener('click', async () => {
      const name = prompt('New folder name'); if (!name) return;
      try { await api('/api/files/mkdir', { method: 'POST', body: JSON.stringify({ path: [state.path, name].filter(Boolean).join('/') }) }); loadFiles(); }
      catch (e) { toast(e.message); }
    });
    $('copySMB').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText($('smbAddress').textContent); toast('SMB address copied.'); }
      catch (_) { toast('Copy is unavailable in this browser.'); }
    });
    document.querySelectorAll('[data-service]').forEach(input => input.addEventListener('change', async () => {
      try { await api('/api/services', { method: 'POST', body: JSON.stringify({ service: input.dataset.service, enabled: input.checked }) }); toast(`${input.dataset.service} service updated.`); }
      catch (e) { input.checked = !input.checked; toast(e.message); }
    }));
    document.querySelectorAll('[data-toggle-widget]').forEach(input => {
      const key = `tern.widget.${input.dataset.toggleWidget}`;
      const saved = localStorage.getItem(key);
      if (saved !== null) input.checked = saved === '1';
      const widget = document.querySelector(`[data-widget="${input.dataset.toggleWidget}"]`);
      if (widget) widget.classList.toggle('hidden', !input.checked);
      input.addEventListener('change', () => {
        localStorage.setItem(key, input.checked ? '1' : '0');
        if (widget) widget.classList.toggle('hidden', !input.checked);
      });
    });
    $('passwordForm').addEventListener('submit', async e => {
      e.preventDefault();
      try { await api('/api/auth/change', { method: 'POST', body: JSON.stringify({ current: $('currentPassword').value, password: $('newPassword').value }) }); toast('Password updated. Sign in with the new password.'); showLogin(); }
      catch (err) { toast(err.message); }
    });
    $('showSystemInfo').addEventListener('click', async () => {
      try { const d = await api('/api/logs'); $('systemLog').classList.remove('hidden'); $('systemLog').textContent = d.log; }
      catch (e) { toast(e.message); }
    });
    $('rebootButton').addEventListener('click', async () => {
      if (!confirm('Reboot TernOS now? Running apps and VMs will be interrupted.')) return;
      try { await api('/api/power', { method: 'POST', body: JSON.stringify({ action: 'reboot' }) }); toast('Reboot requested.'); }
      catch (e) { toast(e.message); }
    });
    $('poweroffButton').addEventListener('click', async () => {
      if (!confirm('Shut down TernOS now? Running apps and VMs will stop.')) return;
      try { await api('/api/power', { method: 'POST', body: JSON.stringify({ action: 'poweroff' }) }); toast('Shutdown requested.'); }
      catch (e) { toast(e.message); }
    });
  }
  bind(); checkSession(); setInterval(()=>{if(!$('appShell').classList.contains('hidden'))refreshStatus();},30000);
})();
