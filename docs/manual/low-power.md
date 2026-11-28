# Ultra-low-power mode

Ultra-low-power mode is a recoverable appliance state, not hibernation. The Linux kernel and a small management path remain in memory. The NAS keeps its network interface, persistent `/data` storage, HTTPS agent and recovery controls available so the website can wake it again.

## What changes

- Running virtual machines must be stopped first. TernOS refuses to enter this mode while a QEMU guest process is still active; it does not kill a guest to save power.
- If Docker, SMB or SSH were running, TernOS records that state on the persistent data disk and stops those optional services.
- CPU frequency governors are switched to `powersave` where the hardware exposes a writable governor. Previous governor values are stored and restored on exit.
- Service configuration and container/VM disk files remain on the persistent SSD. Processes are stopped, not swapped or serialized to the SSD.

## Enter from the website

1. Sign in to TernOS Connect and open the NAS console.
2. Stop every VM from the Virtual Machines section.
3. Open Overview and choose **Enter ultra-low-power mode**.
4. The full-screen recovery panel confirms that the secure management connection remains available.

The portal polls the NAS power-state endpoint, so it can also display this panel when the physical power button was used to enter the mode.

## Wake from the website

Choose **Quit ultra-low-power mode** on the recovery panel. The NAS removes the low-power marker, restores the CPU governors and restarts the services that were running before entry. Services that were already disabled remain disabled.

## Wake locally

The physical power/sleep button opens the TernOS local quick-action screen. While ultra-low-power mode is active, the screen displays a dedicated recovery page with:

- `1` — Quit ultra-low-power mode.
- `0` — Keep ultra-low-power mode active.

The page is a small text-mode TTY interface, not a desktop browser or graphical shell. This avoids starting a desktop environment just to show a recovery screen.

## What remains available

The kernel, network link, persistent storage, TLS management agent and its recovery endpoint stay resident. The web portal can therefore issue the exit command. SMB, Docker workloads, SSH and guest VMs are not available until the mode is exited.

## Limits

This mode reduces optional service activity, but it does not power down the CPU, kernel, NIC, RAM or storage controller. It is not ACPI S3 suspend, S4 hibernation or an SSD snapshot of the running system. Actual wattage and idle memory depend on the machine and must be measured on the target hardware.
