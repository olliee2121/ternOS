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

## Online cloud builds

TernOS includes a GitHub Actions builder, so the ISO can be compiled on a hosted Ubuntu 24.04 runner without a local Linux machine.

1. Push the source tree to a GitHub repository and make sure Actions are enabled.
2. Open the repository's **Actions** tab and choose **Build TernOS ISO**.
3. Press **Run workflow**, choose the branch or version tag, and start the run. Leave **Publish a GitHub Release** off for a normal test build.
4. When the run completes, download the `ternos-x86_64-iso` artifact. It contains the ISO, checksum and build metadata.
5. When diagnosing a failure, download `ternos-build-diagnostics`; it contains the build log and metadata generated before the failure.

The [cloud build console]({{ '/build/' | relative_url }}) on the GitHub Pages site displays recent runs for public repositories and links directly to the workflow. It does not store a GitHub token. Starting a build requires a GitHub account with write access to the repository.

A push to `main` that changes build-relevant source files starts a build. Matching pull requests are built as well. Pushing a version tag such as `v0.2.0` builds the ISO and publishes a GitHub Release. A manual run can publish a release only when it is started from a `v*` tag and the release option is enabled.

The ISO artifact is retained for 30 days and diagnostics for 14 days. Versioned GitHub Releases are the long-term download location. GitHub-hosted runner availability and usage limits depend on the repository and account. A successful cloud compilation and checksum are not proof of physical hardware compatibility; boot-test the ISO before relying on it.

