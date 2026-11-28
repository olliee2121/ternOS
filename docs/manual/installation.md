# Installation and first boot

## 1. Prepare the ISO

Build it with the GitHub Actions workflow or with `./scripts/build-iso.sh`. The output is named `ternos-x86_64.iso`.

## 2. Write a bootable USB

Use Rufus or balenaEtcher to write the ISO to a USB drive. Writing an image erases the selected USB drive, so double-check the device before confirming. TernOS supports x86_64 UEFI and legacy BIOS boot targets.

## 3. Boot the server

Boot the target machine from the USB drive. For VM performance, enable Intel VT-x or AMD-V in the firmware setup. The first image is a live appliance image; a guided disk installer is not included in this initial release.

Connect Ethernet before booting when possible. The network startup script attempts DHCP on wired network interfaces. Wi-Fi needs an adapter driver/firmware and a configured `wpa_supplicant` file.

## 4. First login

The console prints a generated first-boot administrator password on TTY 1. Open a browser on the server or another device on the same trusted LAN:

```text
https://<NAS-IP>:8443
```

The certificate is self-signed, so the browser will display a certificate warning. Only proceed when you know you are connected to your own TernOS device. Change the password in Settings immediately. Passwords must contain at least 14 characters.

Changing the dashboard password also updates the Samba password after the SMB account has been initialized.

## 5. Make data persistent

The ISO boots with a temporary root filesystem. Attach a separate disk or prepare a partition formatted as ext4 and labelled `TERN_DATA`. At boot, TernOS mounts that volume at `/data`. This holds:

- `/data/shares`: files exposed through SMB and the browser file manager.
- `/data/tern`: administrator credentials, TLS key and app Compose files.
- `/data/docker`: Docker images, layers and volumes.
- `/data/vms`: virtual machine definitions and disks.
- `/data/isos`: installation ISOs used by guest VMs.

Without a `TERN_DATA` partition, data under `/data` is temporary and will be lost on reboot. Do not use the live image as a permanent NAS until persistent storage is configured and tested.

For a physical disk, identify the correct partition before formatting it. Formatting destroys the selected partition. Example for a newly-created empty partition only:

```bash
sudo mkfs.ext4 -L TERN_DATA /dev/sdX1
```

Replace `/dev/sdX1` only after verifying the device with `lsblk`. Never run this against a disk containing files you need.

## 6. Connect a computer to the NAS

Open the Files & Storage page to see the SMB path. On Windows, enter `\\ternos\Storage` in File Explorer. On macOS, use Finder → Go → Connect to Server and enter `smb://ternos/Storage`. On Linux, connect to `smb://ternos/Storage` in the file manager. Use the same username `tern` and your administrator password.

## 7. Install to a physical system

This version does not contain a guided installer that repartitions the boot drive. The supported first test is booting from USB with a separate persistent data disk. A safe install-to-disk workflow is planned; do not assume the ISO will install itself to the host disk.
