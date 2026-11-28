# Roadmap and current limitations

This repository is a first working foundation, not a finished production NAS or hypervisor distribution.

## Included in the initial source drop

- Custom Buildroot external tree and x86_64 defconfig.
- UEFI/BIOS ISO image target.
- Remote dashboard, authentication, service controls, browser file manager and widgets.
- SMB network share.
- Docker Engine and Compose stack deployment.
- QEMU/KVM VM create/start/stop baseline.
- Local ACPI power/sleep quick menu.
- GitHub Actions ISO build, release artifact, and GitHub Pages documentation.

## Next engineering milestones

1. Complete clean-build validation against the pinned Buildroot release and test on a physical x86_64 host.
2. Add a safe disk installer with partition preview, confirmation and rollback safeguards.
3. Add storage health, SMART, disk inventory, share management, snapshots and backup scheduling.
4. Add VM browser console streaming, snapshots, cloning, bridges and per-VM network rules.
5. Add app templates/catalog import, stack updates, logs, health checks and backup/restore.
6. Add a local framebuffer/terminal control panel with keyboard navigation and optional local display output.
7. Add signed update bundles, secure boot planning, firewall configuration and update recovery.
8. Measure idle memory on physical hardware, then tune the image based on actual process and kernel measurements.

## Memory target reality

A 10 MB idle target is not a valid expectation for a Linux kernel plus SMB, TLS management, device discovery and remote services. The best low-memory behavior comes from keeping Docker, QEMU and SSH stopped until used, minimizing optional kernel/modules, and not loading a desktop environment. Measurements must be taken on the final hardware and build; this project does not fabricate a RAM benchmark.
