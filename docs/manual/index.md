# TernOS manual

TernOS is a small, source-built server appliance with three jobs: share files, run containerised applications, and host virtual machines. TernOS Connect adds a member account and website to manage multiple NAS appliances from a phone or computer.

## Manual sections

- [Installation and first boot](installation.md)
- [Build locally or in the cloud](building.md)
- [Using the dashboard and TernOS Connect](dashboard.md)
- [NAS shares and storage](nas-storage.md)
- [Docker, Compose and app compatibility](containers.md)
- [Virtual machines and installer ISOs](virtual-machines.md)
- [Ultra-low-power mode](low-power.md)
- [Power button and local controls](local-controls.md)
- [Building the ISO](building.md)
- [Security and networking](security.md)
- [Troubleshooting](troubleshooting.md)
- [Roadmap and current limitations](roadmap.md)

## Quick links

- TernOS Connect: [open the website](https://headless-hzpkppultqy-olliee2121-140a.wix-site-host.com/)
- Local management interface: `https://<ternos-ip>:8443`
- SMB share: `\\<ternos-hostname>\Storage`
- SSH/SFTP: disabled until explicitly enabled in Settings
- Persistent data volume label: `TERN_DATA`

The HTTPS certificate is self-signed on first boot, so a browser warning is expected until you install/trust your own certificate. Do not bypass certificate warnings on an unfamiliar device or network.
