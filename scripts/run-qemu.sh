#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ISO="$ROOT/output/images/ternos-x86_64.iso"
if [[ ! -s "$ISO" ]]; then
  echo "ISO not found. Run ./scripts/build-iso.sh first." >&2
  exit 1
fi
QEMU="$(command -v qemu-system-x86_64 || true)"
if [[ -z "$QEMU" ]]; then
  echo "qemu-system-x86_64 is required. Install QEMU on the build host." >&2
  exit 1
fi
args=(-m "${TERN_QEMU_RAM:-4096}" -smp "${TERN_QEMU_CPUS:-4}" -cdrom "$ISO" -boot d -nic user,model=virtio-net-pci,hostfwd=tcp::8443-:8443,hostfwd=tcp::4445-:445 -display "${TERN_QEMU_DISPLAY:-sdl}" -serial mon:stdio)
if [[ -e /dev/kvm && -r /dev/kvm && -w /dev/kvm ]]; then args+=(-enable-kvm); fi
if [[ -n "${TERN_DATA_DISK:-}" ]]; then
  [[ -f "$TERN_DATA_DISK" ]] || { echo "Data disk does not exist: $TERN_DATA_DISK" >&2; exit 1; }
  args+=(-drive "file=$TERN_DATA_DISK,if=virtio,format=raw")
else
  echo "No data disk attached. NAS data in /data will be temporary for this VM run."
fi
exec "$QEMU" "${args[@]}"
