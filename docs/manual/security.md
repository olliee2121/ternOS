# Security and networking

TernOS is a server operating system. The management agent can read and write NAS files, deploy Compose stacks, manage virtual machines, and power off the host. Anyone with NAS administrator access effectively controls the machine.

## Default safeguards

- Password login protected by a salted PBKDF2-HMAC-SHA256 record.
- 12-hour NAS sessions; website bearer tokens are kept in the current browser tab's `sessionStorage`.
- HTTPS-only dashboard listener on TCP 8443.
- Strict browser security headers and exact Origin allowlisting for website control.
- `TERN_ALLOWED_ORIGINS` or `/data/tern/allowed-origins.txt` can add exact HTTPS origins; wildcards are not supported.
- File manager paths are restricted to `/data/shares` and checked against symlink escapes.
- URL imports resolve public IPs, reject private/loopback/link-local targets, and re-check each redirect.
- SMB guest access is disabled and SMB1 is not enabled.
- SSH/SFTP is off by default and configured for public-key authentication only.
- Docker is off by default and can be enabled when required.

## TernOS Connect remote access

The Wix portal stores a NAS ID, display name, HTTPS endpoint and timestamps in a member-private device record. It does not store the NAS administrator password, active bearer token, shared files, ISO contents, VM disks or Docker data.

The portal sends file and ISO uploads directly from the browser to the selected NAS. Its website origin is explicitly allowlisted in the appliance agent. Pairing verifies the reported NAS ID at the supplied endpoint before storing the device record.

The portal is not a cloud relay. Your browser must have a network route to the NAS over the same LAN, a private VPN, or a separately configured HTTPS reverse proxy. Do not expose SMB, SSH, or the NAS management listener directly to the public internet. If a reverse proxy is used, configure authentication, rate limiting, a trusted TLS certificate and a narrow allowlist.

## First-boot certificate

TernOS creates a self-signed TLS certificate on first boot. This encrypts the connection but does not provide public certificate identity validation. Before connecting from the website, install a certificate trusted by your browser or put TernOS behind a trusted VPN/reverse proxy configured with proper TLS. Do not ignore certificate warnings for devices you cannot independently verify.

## LAN and internet exposure

Use TernOS on a private trusted network. Do not forward ports 445/SMB, 22/SSH, or 8443/dashboard from the public internet. Prefer a private VPN for remote access. The first release does not provide login rate limiting, a full firewall wizard, intrusion detection, an automatic security update manager, or a multi-user role system. Keep the dashboard on a trusted LAN or private VPN; do not expose it directly to the public internet.

## Container trust

A Compose document can request host bind mounts, privileged access, host networking, and exposed ports. Treat Compose files like shell scripts with system-level consequences. Review them before deployment and only use maintained images from trusted publishers.
