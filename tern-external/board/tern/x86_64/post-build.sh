#!/bin/sh
set -eu
TARGET="$1"
EXTERNAL_DIR="$2"
OVERLAY="$EXTERNAL_DIR/board/tern/x86_64/rootfs-overlay"

# Buildroot packages install their own init scripts after the rootfs overlay is
# copied. Re-apply TernOS policy last so Docker and SSH remain opt-in at boot.
for service in S30tern-data S40tern-network S50sshd S60dockerd S85smb S90tern-agent; do
    if [ -f "$OVERLAY/etc/init.d/$service" ]; then
        install -D -m 0755 "$OVERLAY/etc/init.d/$service" "$TARGET/etc/init.d/$service"
    fi
done
for item in etc/samba/smb.conf etc/ssh/sshd_config etc/acpi/events/power etc/acpi/events/sleep usr/bin/tern-power-menu usr/bin/tern-first-login usr/bin/tern-ultra-low-power; do
    if [ -f "$OVERLAY/$item" ]; then
        install -D -m 0644 "$OVERLAY/$item" "$TARGET/$item"
    fi
done
chmod 0755 "$TARGET/usr/bin/tern-power-menu" "$TARGET/usr/bin/tern-first-login" "$TARGET/usr/bin/tern-ultra-low-power"

# Publish the full manual inside the built-in web dashboard.
install -d "$TARGET/usr/share/tern/web/manual"
python3 "$EXTERNAL_DIR/../scripts/render-docs.py" "$EXTERNAL_DIR/../docs/manual" "$TARGET/usr/share/tern/web/manual"

# Remove the package default; TernOS initializes its persistent SMB database itself.
rm -f "$TARGET/etc/init.d/S91smb"

# Persisted state and log locations are created at boot, not baked into the ISO.
install -d "$TARGET/data/shares" "$TARGET/var/log/tern" "$TARGET/var/log/samba"
chmod 0750 "$TARGET/data/shares"

# The service scripts are SysV init scripts in this small appliance image.
find "$TARGET/etc/init.d" -maxdepth 1 -type f -name 'S[0-9][0-9]*' -exec chmod 0755 {} \;
