# Power button and local controls

TernOS is headless by design. It does not start a full graphical desktop environment. The local screen presents a console and a small quick-action menu.

## Power/sleep key

The ACPI event rules map `button/power.*` and `button/sleep.*` events to `/usr/bin/tern-power-menu`. A short press therefore opens the local menu instead of immediately powering off or suspending the machine, provided the hardware exposes the event through ACPI and `acpid` receives it.

The menu can show network addresses, start/stop Docker, switch to the shell, reboot, shut down, enter ultra-low-power mode, or close the menu. While the mode is active, the same local TTY shows a recovery screen with **Quit ultra-low-power mode**. See [Ultra-low-power mode](low-power.md). If the laptop firmware or keyboard sends a different event, check `acpi_listen` and adjust `/etc/acpi/events/power` or `sleep` accordingly.

## Remote power controls

Settings includes reboot and shutdown buttons. These are administrator-only actions. Running VMs and container applications will be interrupted, so stop workloads and ensure filesystems are healthy first.

## Services

- SMB is enabled by default for the NAS share.
- Docker Engine is disabled by default; once enabled, its startup preference persists until disabled.
- SSH/SFTP is disabled by default and requires authorized public keys before use.

The quick menu is deliberately text-based to avoid the memory and maintenance cost of a full desktop shell. The richer dashboard runs in a normal web browser on the NAS or any LAN device.
