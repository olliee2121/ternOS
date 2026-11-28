#!/usr/bin/env bash
set -Eeuo pipefail
if [[ $# -lt 2 || $# -gt 3 ]]; then
  echo "Usage: $0 <disk-file.raw> <size-GiB> [label]" >&2
  exit 2
fi
FILE="$1"; SIZE="$2"; LABEL="${3:-TERN_DATA}"
[[ "$SIZE" =~ ^[1-9][0-9]{0,3}$ ]] || { echo "Size must be a positive whole number of GiB." >&2; exit 2; }
for tool in qemu-img mkfs.ext4 losetup; do command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }; done
if [[ "$EUID" -ne 0 ]]; then
  echo "Run this helper as root; it creates and formats a new image file." >&2
  exit 1
fi
mkdir -p "$(dirname "$FILE")"
[[ ! -e "$FILE" ]] || { echo "Refusing to overwrite existing file: $FILE" >&2; exit 1; }
qemu-img create -f raw "$FILE" "${SIZE}G"
LOOP="$(losetup --find --show "$FILE")"
cleanup() { losetup -d "$LOOP" 2>/dev/null || true; }
trap cleanup EXIT
mkfs.ext4 -F -L "$LABEL" "$LOOP"
echo "Created $FILE (${SIZE} GiB, ext4 label $LABEL). Attach it as the TernOS data disk."
