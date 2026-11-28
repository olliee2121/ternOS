---
title: TernOS | NAS and VM appliance
---

<p class="eyebrow">A custom-built Linux appliance</p>

# One small server. Your files, apps and virtual machines.

<p class="lead">TernOS is a purpose-built x86_64 NAS and virtualisation system with a browser-based control center. Manage it from the server, a laptop, or your phone on the same trusted network.</p>

<div class="actions">
  <a class="button" data-gh-action="build-iso.yml" href="https://github.com">Build ISO on GitHub</a>
  <a class="button secondary" data-gh-release href="https://github.com">Download latest release</a>
  <a class="button tertiary" href="{{ '/manual/' | relative_url }}">Read the manual</a>
  <a class="button tertiary" href="https://headless-hzpkppultqy-olliee2121-140a.wix-site-host.com/">Open TernOS Connect</a>
</div>

<div class="grid">
  <section class="card"><span class="tag">NAS</span><h3>Your files across devices</h3><p>SMB/CIFS share for Windows, macOS and Linux file managers, plus a built-in browser file manager.</p></section>
  <section class="card"><span class="tag">CONTAINERS</span><h3>Multi-app Docker host</h3><p>Docker Engine, Compose stacks, Docker Hub discovery and images from OCI-compatible registries.</p></section>
  <section class="card"><span class="tag">VIRTUALISATION</span><h3>Multiple QEMU guests</h3><p>Create guest disks, start and stop VMs, use KVM acceleration when available.</p></section>
  <section class="card"><span class="tag">REMOTE UI</span><h3>TernOS Connect</h3><p>Member accounts, NAS ID pairing, browser uploads, multiple-device controls and a remote recovery screen.</p></section>
  <section class="card"><span class="tag">LOW POWER</span><h3>Ultra-low-power mode</h3><p>Pause optional services and wake from the website or the physical power/sleep button.</p></section>
</div>

## Build your ISO

1. Create a new GitHub repository and upload this source tree.
2. Enable Pages in **Settings → Pages → Build and deployment → GitHub Actions**.
3. Press **Build ISO on GitHub** above, then select **Run workflow**.
4. Open the finished run and download the `ternos-x86_64-iso` artifact. Tag builds also attach the ISO to a GitHub Release.
5. Write the ISO to a USB drive with Rufus or balenaEtcher and boot your x86_64 machine.

<div class="note"><strong>Early engineering build:</strong> this is a source project and an automated ISO pipeline, not a fully validated production NAS. The first release is headless, needs a separate persistent disk labelled <code>TERN_DATA</code>, and does not include a guided disk installer or browser VM console. The Wix portal connects directly to the NAS over your LAN or private VPN; it is not a cloud relay. Review the manual before installing.</div>

## Documentation

- [Install and first boot](manual/installation.html)
- [Dashboard and widgets](manual/dashboard.html)
- [NAS shares and persistent storage](manual/nas-storage.html)
- [Docker, Compose and app compatibility](manual/containers.html)
- [Virtual machines](manual/virtual-machines.html)
- [Ultra-low-power mode](manual/low-power.html)
- [Power button and local controls](manual/local-controls.html)
- [Build the ISO locally](manual/building.html)
- [Security and networking](manual/security.html)
- [Troubleshooting](manual/troubleshooting.html)
- [Roadmap and limitations](manual/roadmap.html)

## About the base system

TernOS is not a remix of an existing distro. Buildroot is used as the source-based build framework to assemble the upstream Linux kernel and selected packages into a custom root filesystem. TernOS supplies its own configuration, boot policy, services, management agent and interface.
