# Virtual machines

TernOS uses QEMU system emulation. When `/dev/kvm` is available, the manager enables KVM acceleration. Otherwise it falls back to QEMU TCG software emulation, which can be much slower.

## Requirements

- x86_64 CPU with Intel VT-x or AMD-V enabled for practical performance.
- Enough physical RAM for the host and every guest. The UI accepts a guest memory setting, but it does not reserve memory at VM creation time.
- Persistent storage mounted at `/data` for VM disk images.
- Installer ISOs stored in `/data/isos`.

## Import installer images from the website

Open [TernOS Connect](https://headless-hzpkppultqy-olliee2121-140a.wix-site-host.com/), pair the NAS and open its Virtual Machines or ISO Store section.

You can:

1. Select an `.iso` file from the computer or phone and upload it directly to the NAS.
2. Paste a public direct ISO URL and let the NAS download it, with redirects and destination IP addresses validated.
3. Browse the curated catalogue of Linux distributions, NAS systems, hypervisors, BSDs and network appliances. Catalogue entries link to publisher download pages; only entries with a verified direct link have a one-click NAS download.
4. Select an ISO already stored on the appliance when creating a VM.

Computer uploads are controlled by the website only. The local appliance screen can select an existing ISO but does not expose a file picker.

## Create a guest

1. Add an installer ISO in TernOS Connect.
2. Open Virtual Machines.
3. Enter a VM name, RAM, CPU count, disk size and the ISO filename.
4. Create the VM disk.
5. Start the VM from the inventory.

Guest disk images are qcow2 files in `/data/vms/<vm-name>/disk.qcow2`. Serial output is written to `serial.log`.

## Networking

Guests use QEMU user-mode NAT networking by default. This is convenient for outbound guest access but does not automatically make guest services reachable from other LAN devices. Bridged networking and per-VM port-forward configuration are future work.

## Current limitations

The manager does not yet provide browser VGA/SPICE/VNC console streaming, snapshots, cloning, live migration, PCI passthrough, USB passthrough UI, or full libvirt integration. It is a useful starter host manager rather than a replacement for mature hypervisor management software.
