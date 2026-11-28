# Troubleshooting

## I cannot open the dashboard

1. Check that the server received an IP address with `ip -brief address`.
2. Open `https://<NAS-IP>:8443` from the same trusted LAN.
3. Check `/var/log/tern/agent.log` from the local console.
4. Confirm TCP 8443 is not blocked by another network firewall.
5. Expect a first-boot self-signed certificate warning. Verify the IP/device before proceeding.

## The power key does not open the menu

Run `acpi_listen` from a console and press the key. If no ACPI event appears, the firmware may not expose it as an ACPI button. If a different event appears, update `/etc/acpi/events/power` or `sleep`, then restart `acpid`.

## SMB share is not visible

Check `pidof smbd`, check that `/data` is mounted, and use the IP address rather than the hostname. Confirm the account `tern` exists and that the password was initialized. The browser file manager can still help distinguish a network-sharing problem from a storage problem.

## My files disappeared after reboot

The likely cause is that no disk labelled `TERN_DATA` was mounted. Without that volume, the live image uses temporary `/data`. Check `blkid` and `/proc/mounts` before copying data back.

## Docker says it cannot connect

Open Settings and enable Docker Engine, then refresh Applications. Confirm `/var/run/docker.sock` exists and inspect the Docker daemon logs. Docker needs cgroups, namespaces, overlay filesystem, bridge/veth and netfilter support from the kernel configuration.

## A container image will not start

Check the image architecture, required kernel features, port conflicts, bind mount paths and environment variables. This image is x86_64. ARM-only images are not native x86_64 workloads.

## KVM is unavailable

Enable Intel VT-x/AMD-V in firmware. Check CPU virtualization support and `/dev/kvm`. If KVM is absent, QEMU TCG may still work but be much slower.

## Build fails

Keep the full GitHub Actions or local build log. Confirm host packages are installed, storage space is available, and the checked-out Buildroot version is the pinned release. For external-tree Kconfig problems, check the exact symbol spelling in the Buildroot release's package `Config.in` files.
