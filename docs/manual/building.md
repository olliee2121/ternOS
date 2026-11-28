# Building TernOS

## Build host

Use a Linux x86_64 machine. A clean Ubuntu 24.04 host is a convenient reference environment.

Install build prerequisites:

```bash
sudo apt update
sudo apt install -y build-essential gcc g++ make bash perl patch cpio rsync bc file unzip wget git python3 \
  libncurses-dev libssl-dev libelf-dev flex bison pkg-config xorriso mtools grub-pc-bin grub-efi-amd64-bin
```

The GitHub workflow installs an equivalent set of packages on its runner.

## One-command build

From the repository root:

```bash
./scripts/build-iso.sh
```

The script downloads Buildroot 2026.08.2, applies `tern-external/configs/tern_x86_64_defconfig`, and builds the appliance. The ISO and checksum are written to:

```text
output/images/ternos-x86_64.iso
output/images/ternos-x86_64.iso.sha256
```

To regenerate the configuration from the checked-in defconfig:

```bash
./scripts/build-iso.sh --reconfigure
```

To boot the ISO in QEMU:

```bash
./scripts/run-qemu.sh
```

The QEMU helper exposes the dashboard on host TCP port 8443 and SMB on host port 4445. Open `https://127.0.0.1:8443`. A data image can be attached with `TERN_DATA_DISK=/path/to/tern-data.img`.

## Buildroot external tree

`tern-external/` is the project-owned Buildroot external tree. `external.desc` identifies it; `Config.in` and `external.mk` expose the custom Go agent. The defconfig selects the upstream Linux x86_64 baseline plus `linux.fragment`, rootfs overlay, custom SysV services, GRUB2, and the ISO9660 filesystem target.

Buildroot is the build framework, not the source of a prebuilt distro base. It compiles the chosen kernel and userspace packages into TernOS's root filesystem.

## CI and releases

The GitHub Actions workflow runs on demand from Actions → Build TernOS ISO → Run workflow. It uploads `ternos-x86_64.iso` and its SHA-256 checksum as an artifact. Pushing a version tag such as `v0.1.0` additionally creates a GitHub Release with the ISO attached.

The build is substantial and can take time. If an upstream package or toolchain change breaks the build, inspect the failing job log, then open a PR with the fix. Never label an ISO as tested on physical hardware unless it has actually been boot-tested there.
