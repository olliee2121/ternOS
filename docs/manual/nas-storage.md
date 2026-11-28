# NAS shares and storage

## SMB/CIFS file share

TernOS provides one authenticated SMB share named `Storage`, backed by `/data/shares`. It is visible to Windows File Explorer, macOS Finder, and Linux file managers using SMB/CIFS.

- Windows: `\\ternos\Storage`
- macOS/Linux: `smb://ternos/Storage`
- Username: `tern`
- Password: the TernOS administrator password

Use the NAS IP instead of `ternos` if local name resolution does not work, for example `\\192.168.1.50\Storage`.

SMB2 or newer is required. Guest access is disabled. The `tern` user has read/write access to the shared folder.

## Website file manager

Use [TernOS Connect](https://headless-hzpkppultqy-olliee2121-140a.wix-site-host.com/) to manage files from a computer or phone. Pair the NAS, open its Files section and select **Upload from computer**. The browser sends each selected file directly to the selected NAS. File contents are not uploaded to the Wix portal.

The same page can import a file from a public HTTP(S) URL. The NAS resolves and checks public IP addresses, revalidates redirects, rejects private/loopback/link-local targets and applies a transfer-size limit. Prefer HTTPS URLs from trusted publishers. URL import is not a way to access another machine's private LAN services.

The built-in local dashboard can browse, download, delete and create folders in the share, but its computer-file picker has been removed. Computer uploads are website-only.

## Persistent data layout

A disk labelled `TERN_DATA` is mounted at `/data`. This is intentionally separate from the boot image so the OS can be rebuilt or updated without replacing user files and VM disks. Back up this volume before changing storage layouts.

Important directories:

- `/data/shares` — SMB and browser-managed user files.
- `/data/isos` — installer ISO images managed by the website.
- `/data/vms` — QEMU guest configuration and virtual disks.
- `/data/docker` — Docker Engine image and container data.
- `/data/tern` — appliance settings, NAS identity, local credentials and low-power state.

## Filesystems and expansion

The image includes tools for ext4 and Btrfs, and support tools for NTFS and exFAT volumes. Automatic RAID management, SMART dashboards, ZFS, snapshots UI, disk pooling, and filesystem repair workflows are not implemented yet.

## Safe removal

Stop container applications and VMs that use a disk before removing it. Unmount filesystems cleanly. Never unplug a mounted drive during writes. Keep at least one separate backup of important data.
