SHELL := /bin/bash
PROJECT := TernOS
BUILDROOT_VERSION := 2026.08.2
BUILDROOT_DIR := $(CURDIR)/.build/buildroot-$(BUILDROOT_VERSION)
OUTPUT_DIR := $(CURDIR)/output
EXTERNAL_DIR := $(CURDIR)/tern-external

.PHONY: help build iso clean defconfig qemu
help:
	@echo 'TernOS build targets:'
	@echo '  make build     Download pinned Buildroot and build the ISO'
	@echo '  make iso       Alias for build'
	@echo '  make defconfig Re-create output/.config from the TernOS defconfig'
	@echo '  make qemu      Boot the generated ISO in QEMU (requires qemu-system-x86_64)'
	@echo '  make clean     Remove Buildroot output (keeps downloaded source)'

build iso:
	./scripts/build-iso.sh

defconfig:
	./scripts/build-iso.sh --reconfigure

qemu:
	./scripts/run-qemu.sh

clean:
	rm -rf "$(OUTPUT_DIR)"
