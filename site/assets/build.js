(() => {
  const latest = document.getElementById('build-latest');
  const runsBox = document.getElementById('build-runs');
  if (!latest || !runsBox) return;

  const refreshState = document.getElementById('build-refresh-state');
  const sourceLink = document.getElementById('repoLink');
  const actionLink = document.querySelector('[data-gh-action="build-iso.yml"]');
  const releaseLink = document.querySelector('[data-gh-release]');
  const allRunsLink = document.querySelector('[data-gh-workflow-runs]');

  function repositoryFromPage() {
    if (!sourceLink) return null;
    try {
      const url = new URL(sourceLink.href);
      const parts = url.pathname.split('/').filter(Boolean);
      if (url.hostname !== 'github.com' || parts.length < 2) return null;
      return { owner: parts[0], name: parts[1] };
    } catch {
      return null;
    }
  }

  function node(tag, className, value) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (value !== undefined) el.textContent = value;
    return el;
  }

  function prettyStatus(run) {
    if (run.status !== 'completed') return run.status === 'in_progress' ? 'Building' : 'Queued';
    return run.conclusion === 'success' ? 'Succeeded' :
      run.conclusion === 'cancelled' ? 'Cancelled' :
      run.conclusion === 'skipped' ? 'Skipped' : 'Failed';
  }

  function statusClass(run) {
    if (run.status !== 'completed') return 'running';
    if (run.conclusion === 'success') return 'success';
    if (run.conclusion === 'cancelled' || run.conclusion === 'skipped') return 'neutral';
    return 'failure';
  }

  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Unknown time' : date.toLocaleString();
  }

  function renderRuns(runs, repoUrl) {
    runsBox.replaceChildren();
    if (!runs.length) {
      runsBox.append(node('p', 'muted', 'No cloud builds have run in this repository yet.'));
      latest.textContent = 'No build history found. Start the first cloud build from GitHub Actions.';
      return;
    }

    const first = runs[0];
    const latestSummary = node('div', 'latest-summary');
    latestSummary.append(node('span', `status-pill ${statusClass(first)}`, prettyStatus(first)));
    const latestText = node('div', 'latest-copy');
    latestText.append(node('strong', '', first.display_title || 'TernOS ISO build'));
    latestText.append(node('span', 'muted', `${first.head_branch || 'unknown ref'} · ${formatDate(first.updated_at || first.created_at)}`));
    latestSummary.append(latestText);
    const openLatest = node('a', 'text-link', 'Open latest run');
    openLatest.href = first.html_url;
    openLatest.target = '_blank';
    openLatest.rel = 'noopener noreferrer';
    latestSummary.append(openLatest);
    latest.replaceChildren(latestSummary);

    runs.slice(0, 8).forEach(run => {
      const row = node('article', 'build-run');
      const main = node('div', 'build-run-main');
      const title = node('a', 'build-run-title', run.display_title || `Build #${run.run_number}`);
      title.href = run.html_url;
      title.target = '_blank';
      title.rel = 'noopener noreferrer';
      main.append(title);
      main.append(node('span', 'muted', `${run.head_branch || 'unknown ref'} · ${run.event || 'workflow'} · #${run.run_number}`));
      const meta = node('div', 'build-run-meta');
      meta.append(node('span', `status-pill ${statusClass(run)}`, prettyStatus(run)));
      meta.append(node('span', 'muted', formatDate(run.updated_at || run.created_at)));
      row.append(main, meta);
      runsBox.append(row);
    });
  }

  async function refresh() {
    const repo = repositoryFromPage();
    if (!repo) {
      latest.textContent = 'Connect this site to a GitHub repository by publishing it with GitHub Pages.';
      if (refreshState) refreshState.textContent = 'Repository not detected';
      return;
    }

    const repoUrl = `https://github.com/${repo.owner}/${repo.name}`;
    const workflowUrl = `${repoUrl}/actions/workflows/build-iso.yml`;
    if (actionLink) actionLink.href = workflowUrl;
    if (releaseLink) releaseLink.href = `${repoUrl}/releases/latest`;
    if (allRunsLink) allRunsLink.href = `${repoUrl}/actions/workflows/build-iso.yml`;

    try {
      const response = await fetch(`https://api.github.com/repos/${repo.owner}/${repo.name}/actions/workflows/build-iso.yml/runs?per_page=8`, {
        headers: { Accept: 'application/vnd.github+json' }
      });
      if (!response.ok) {
        throw new Error(response.status === 404 ? 'Workflow or repository is not public yet.' : `GitHub returned HTTP ${response.status}.`);
      }
      const data = await response.json();
      renderRuns(Array.isArray(data.workflow_runs) ? data.workflow_runs : [], repoUrl);
      if (refreshState) refreshState.textContent = `Updated ${new Date().toLocaleTimeString()}`;
    } catch (error) {
      latest.textContent = `${error.message} Open GitHub Actions to view the build status.`;
      runsBox.replaceChildren();
      if (refreshState) refreshState.textContent = 'Status unavailable';
    }
  }

  refresh();
  window.setInterval(refresh, 30000);
})();
