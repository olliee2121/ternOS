#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="2026.08.2"
BUILD_DIR="$ROOT/.build"
BR_DIR="$BUILD_DIR/buildroot-$VERSION"
OUT_DIR="$ROOT/output"
RECONFIGURE=0
for arg in "$@"; do
  case "$arg" in
    --reconfigure) RECONFIGURE=1 ;;
    --help|-h)
      echo "Usage: $0 [--reconfigure]"
      echo "Builds the TernOS x86_64 bootable ISO with Buildroot $VERSION."
      exit 0
      ;;
    *) echo "Unknown argument: $arg" >&2; exit 2 ;;
  esac
done

if [[ "$(uname -s)" != Linux ]]; then
  echo "Build TernOS from Linux (Ubuntu 24.04 or a similar x86_64 build host)." >&2
  exit 1
fi
for tool in make gcc g++ perl python3 rsync cpio wget tar bc file unzip git bison flex pkg-config xorriso mformat; do
  command -v "$tool" >/dev/null 2>&1 || {
    echo "Missing host tool: $tool. See docs/manual/building.md." >&2
    exit 1
  }
done
mkdir -p "$BUILD_DIR"
if [[ ! -d "$BR_DIR" ]]; then
  archive="$BUILD_DIR/buildroot-$VERSION.tar.xz"
  url="https://buildroot.org/downloads/buildroot-$VERSION.tar.xz"
  echo "[1/3] Downloading Buildroot $VERSION..."
  if command -v curl >/dev/null 2>&1; then curl -fL "$url" -o "$archive"; else wget -O "$archive" "$url"; fi
  tar -xJf "$archive" -C "$BUILD_DIR"
fi

export BR2_EXTERNAL="$ROOT/tern-external"
if [[ "$RECONFIGURE" -eq 1 || ! -f "$OUT_DIR/.config" ]]; then
  echo "[2/3] Configuring TernOS..."
  make -C "$BR_DIR" O="$OUT_DIR" tern_x86_64_defconfig
else
  echo "[2/3] Reusing existing output/.config (run with --reconfigure to reset)."
fi

jobs="${JOBS:-$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 2)}"
(( jobs > 8 )) && jobs=8
echo "[3/3] Building TernOS using $jobs job(s)..."
make -C "$BR_DIR" O="$OUT_DIR" -j"$jobs"
ISO="$OUT_DIR/images/ternos-x86_64.iso"
if [[ ! -s "$ISO" ]]; then
  echo "Build completed but ISO was not found at $ISO" >&2
  exit 1
fi
echo
echo "TernOS ISO ready: $ISO"
cat "$ISO.sha256" 2>/dev/null || true
