---
title: TernOS Cloud Build
---

<p class="eyebrow">Build farm · GitHub Actions</p>

# Build TernOS online

<p class="lead">Compile the TernOS x86_64 ISO on a hosted GitHub Actions runner. No local Linux build machine is needed. The finished ISO, checksum and build metadata are attached to the run.</p>

<div class="actions">
  <a class="button" data-gh-action="build-iso.yml" href="https://github.com">Start a cloud build</a>
  <a class="button secondary" data-gh-release href="https://github.com">Download latest release</a>
  <a class="button tertiary" data-gh-workflow-runs href="https://github.com">All build runs</a>
</div>

<section class="build-panel" aria-labelledby="build-status-heading">
  <div class="build-panel-head">
    <div><span class="tag">LIVE STATUS</span><h2 id="build-status-heading">Recent cloud builds</h2></div>
    <span id="build-refresh-state" class="muted">Connecting to GitHub…</span>
  </div>
  <div id="build-latest" class="build-latest" aria-live="polite">Loading latest build information…</div>
  <div id="build-runs" class="build-runs" aria-live="polite"></div>
  <p class="muted build-footnote">This status view reads the public GitHub Actions API. Private repositories may require opening GitHub directly. Refreshes automatically every 30 seconds.</p>
</section>

## Start a build

1. Open **Start a cloud build** and sign in to GitHub.
2. In **Actions → Build TernOS ISO**, select **Run workflow**.
3. Choose the branch or version tag to build. For an ordinary test build, leave **Publish a GitHub Release** disabled.
4. Press **Run workflow**. The build downloads Buildroot 2026.08.2 and compiles TernOS on an Ubuntu 24.04 hosted runner.
5. Open the run when it finishes. Download **ternos-x86_64-iso** for the ISO and SHA-256 checksum. If the build fails, download **ternos-build-diagnostics** for the build log and metadata.

## Automatic builds

A push to `main` that changes TernOS source/build files starts a cloud build. Pull requests that change those files are also built. Pushing a version tag such as `v0.2.0` builds the ISO and publishes a GitHub Release. A manual run can publish a release only when you select a `v*` tag and enable the release option.

## What the hosted build produces

| File | Purpose |
|---|---|
| `ternos-x86_64.iso` | Bootable x86_64 appliance image |
| `ternos-x86_64.iso.sha256` | Integrity checksum for the ISO |
| `build-info.txt` | Source commit, build run, trigger and image metadata |
| `build.log` | Build output for diagnosing failed or successful builds |

## Security and cost

The website never asks for a GitHub personal access token and never stores GitHub credentials. Starting a build happens on GitHub, where GitHub enforces repository permissions. Build artifacts are temporary workflow artifacts retained for 30 days; diagnostic artifacts are retained for 14 days. Public GitHub Releases are the long-term download location for versioned builds.

GitHub-hosted runner availability and usage limits depend on the repository and GitHub account. The first build downloads and compiles a large source set, so it can take a while. Subsequent runs can reuse the Buildroot download cache.

<div class="note"><strong>Build status is not hardware certification.</strong> A successful cloud compile proves that the ISO was created and its checksum verified. It does not prove that the image boots correctly on every PC or that a physical NAS has been tested.</div>
