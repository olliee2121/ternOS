# Dashboard

The appliance ships a small local HTTPS dashboard on TCP port `8443`. A separate Wix-hosted site, TernOS Connect, is the full remote-management console for one or more NAS appliances.

## TernOS Connect website

Open [TernOS Connect](https://headless-hzpkppultqy-olliee2121-140a.wix-site-host.com/) and sign in or register. Pair each appliance using its HTTPS address and NAS ID. Pairing verifies the ID returned by the appliance at that address and asks for the NAS administrator password. The password is not saved in the website or Wix account.

The website manages:

- multiple paired NAS devices under one member account;
- system metrics, service switches, logs, reboot and shutdown;
- NAS share browsing, uploads from the computer, downloads, folder creation and deletion;
- public-URL import into NAS shares;
- VM creation and start/stop, local installer-ISO upload, URL import and ISO catalogue;
- Docker image search/pull and Compose stack deployment, including Compose-file import from the computer;
- ultra-low-power entry and its full-screen exit/wake panel.

Computer-file selections happen on the website. The browser sends the selected bytes directly to the chosen NAS over HTTPS. TernOS Connect does not store the file contents. The same applies to VM ISO and Compose imports.

## NAS reachability

The site is not a cloud tunnel or reverse proxy. The browser must be able to reach the NAS over the same LAN, a private VPN, or a separately configured HTTPS reverse proxy. The NAS needs a browser-trusted HTTPS certificate for a smooth connection. Its first-boot self-signed certificate must be explicitly trusted by the browser before cross-origin website control works.

## Local dashboard

The small on-appliance dashboard shows local system metrics, running containers, VM inventory, the share browser, service switches, local logs and power controls. Computer-file uploads and ISO/Compose file imports are intentionally website-only; the local screen can browse existing shares and select ISOs already stored on the NAS.

## Widgets

The overview shows memory, free storage, container count and VM count. Widget visibility can be changed per browser. The portal is responsive and can be used from a phone, tablet or computer.

## Sessions

The appliance uses a salted PBKDF2-HMAC-SHA256 password record and 12-hour NAS sessions. Website-to-NAS bearer tokens are held in the current browser tab's `sessionStorage` and are not written to the Wix device record. Removing a paired NAS from an account removes the account's reference; it does not wipe or reconfigure the appliance.


### Browser permission for LAN access

Because TernOS Connect is hosted on HTTPS while the NAS is usually on a private LAN address, current Chrome and Edge versions may show a **Local Network Access** permission prompt the first time you pair or connect. Choose **Allow** for this site. This is separate from the NAS administrator password and the NAS's own HTTPS certificate trust. The browser must also be able to reach the NAS over the LAN or VPN.
