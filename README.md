# TernOS

**TernOS is a custom x86_64 NAS and virtualisation appliance.** It boots a custom Buildroot-assembled Linux system, shares files over SMB, runs Docker Compose stacks, hosts QEMU virtual machines, and is managed remotely from the TernOS Connect website.

It is not a Debian, Ubuntu, Fedora, Arch, or other distro remix. The image is assembled from upstream source components with Buildroot as the build tool. TernOS owns its configuration, init policy, boot menu, web agent, dashboard, NAS setup, and VM workflow. It uses the upstream Linux kernel rather than claiming to have invented a new kernel.

## What's in this repository

- `tern-external/`: TernOS Buildroot external tree, x86_64 kernel fragment, GRUB menu, root filesystem overlay, Go management agent, and defconfig.
- `docs/manual/`: the full manual, also installed inside the management dashboard.
- `site/`: GitHub Pages home page, manual and live cloud-build dashboard.
- `connect-site/`: Wix-hosted TernOS Connect portal source (member sign-in, private NAS pairing, browser uploads, VM/ISO and Docker management).
- `.github/workflows/build-iso.yml`: build the ISO in GitHub Actions, publish an artifact and diagnostics, and create GitHub Releases from version tags.
- `.github/workflows/pages.yml`: publish the documentation site.
- `.github/workflows/website-check.yml`: validate Go code, website JavaScript and shell scripts on pushes and pull requests.
- `scripts/build-iso.sh`: local Linux build script.

## Main features in this source release

| Area | Included |
|---|---|
| Remote control | Local HTTPS dashboard plus the TernOS Connect website for multiple NAS devices, member sign-in, NAS ID pairing, status and power controls |
| NAS | SMB/CIFS `Storage` share; website file manager with computer upload, download, URL import, folder and delete actions |
| Containers | Docker Engine, Docker CLI, Compose stacks, Docker Hub search, arbitrary OCI image references |
| Virtualisation | QEMU x86_64, KVM when available, TCG fallback, qcow2 guest disks, multiple VM definitions; website-only computer ISO upload and public URL import |
| ISO store | Curated Linux, NAS, hypervisor, BSD and network OS sources; publisher links and direct downloads where verified |
| Local controls | ACPI power/sleep key opens a TTY quick-action/recovery page; local shutdown, reboot and ultra-low-power exit |
| Ultra-low-power | Pauses previously active Docker, SMB and SSH; requires guests stopped; keeps kernel, network, storage and management agent resident |
| Widgets | RAM, share storage, containers, VMs; per-browser visibility toggles |
| Storage | Persistent `/data` when a partition labelled `TERN_DATA` is attached; ext4/Btrfs tools |
| Remote shell | SSH/SFTP service is opt-in and key-authentication-only |
| Website app imports | Browser uploads NAS files, ISO images and Compose YAML directly to the chosen NAS; website also imports public file/ISO URLs |
| Build | BIOS + UEFI bootable ISO target, GitHub Actions build, Pages documentation and site validation workflows |

## Important limits

- **10 MB idle RAM is not a credible target for this feature set.** A Linux kernel, Samba, HTTPS management service, and device services need more memory than that. Docker is deliberately not started at boot, and QEMU consumes resources only while guests are running. No idle-RAM benchmark is claimed until the image is built and measured on real hardware.
- This release is headless by design. The local screen gets a text-mode quick menu, ultra-low-power recovery screen and shell. TernOS Connect is the remote website console. A full desktop environment is intentionally excluded to keep the image lean.
- The VM manager currently handles creation and start/stop, not browser-based VGA/SPICE console streaming. Serial output is saved per VM. Virt-manager/SPICE-style console access is a future milestone.
- Docker Compose apps from other NAS systems work when their definitions use standard Compose syntax. Proprietary templates, Unraid XML templates, TrueNAS SCALE Helm/Kubernetes apps, and platform-specific add-ons need conversion.
- App catalog search is currently Docker Hub. Images from Docker Hub, GHCR, Quay, and other OCI registries can be pulled by full image reference or declared in a Compose file.
- The ISO is a bootable appliance image, not yet a graphical guided installer. Persistent data is stored on a separate disk/partition labelled `TERN_DATA`. Full ISO build and hardware boot validation must be completed from GitHub Actions or a Linux build host.
- Hardware support depends on the kernel driver and firmware needed by the target machine. The initial defconfig is x86_64 and is not guaranteed to support every Wi-Fi adapter, RAID controller, or GPU.

## TernOS Connect website

Open [TernOS Connect](https://headless-hzpkppultqy-olliee2121-140a.wix-site-host.com/), create an account, and pair each NAS using its HTTPS address and on-device NAS ID. The website stores per-member device metadata only. NAS passwords are used for device sign-in and are not saved. File uploads selected in the website browser are streamed directly to the selected NAS, not stored by Wix. The browser must be able to reach the NAS over its LAN, private VPN, or your own trusted HTTPS endpoint; the portal is not a cloud relay.

## Quick start

1. Create a new empty GitHub repository.
2. Extract this project into it, or use `scripts/push-to-github.sh https://github.com/OWNER/REPOSITORY.git` from a local clone.
3. Enable **Settings → Pages → Build and deployment → Source → GitHub Actions**.
4. Visit the generated Pages site and open **Cloud build console**, or open **Actions → Build TernOS ISO → Run workflow**.
5. Download `ternos-x86_64-iso` from the completed workflow run. If a build fails, download `ternos-build-diagnostics`. A version tag publishes the ISO to a GitHub Release.
6. Write the ISO to a USB drive using Rufus or balenaEtcher, boot the target PC, and follow [the installation and first-boot guide](docs/manual/installation.md).

Read [the full documentation](docs/manual/index.md) before using it as a NAS on a network. See [ultra-low-power mode](docs/manual/low-power.md) for the service-pause and recovery workflow.

## Build locally

Use a Linux x86_64 build host with the packages listed in [Building TernOS](docs/manual/building.md), then run:

```bash
./scripts/build-iso.sh
```

The result is `output/images/ternos-x86_64.iso`. Buildroot downloads are pinned to **2026.08.2** in this repository.

## Security note

Keep the management interface on a trusted LAN or private VPN. The first-boot HTTPS certificate is self-signed. Do not expose SMB, the dashboard, or SSH directly to the public internet. The admin interface controls storage, containers, VMs, and host power, so treat its password as an administrator credential.

## License

Project-specific files are MIT licensed. Third-party components retain their own upstream licenses; see their respective source projects and Buildroot package metadata.


**Browser LAN permission:** current Chromium browsers may prompt for Local Network Access when the HTTPS portal contacts a NAS on a private address. Allow the request for TernOS Connect; this is a browser privacy control, not a NAS login.
