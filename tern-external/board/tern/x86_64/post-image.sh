#!/bin/sh
set -eu
BINARIES_DIR="$1"
ISO="$BINARIES_DIR/rootfs.iso9660"
if [ -f "$ISO" ]; then
    cp -f "$ISO" "$BINARIES_DIR/ternos-x86_64.iso"
    (cd "$BINARIES_DIR" && sha256sum ternos-x86_64.iso > ternos-x86_64.iso.sha256)
else
    echo "Expected Buildroot ISO was not generated: $ISO" >&2
    exit 1
fi
