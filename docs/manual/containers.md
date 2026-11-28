# Docker, Compose and application compatibility

## Starting Docker

Docker Engine is installed but does not start automatically at boot. Open Settings → Services and enable Docker Engine. This keeps the daemon out of the default idle footprint. When enabled, images, layers and container volumes are stored under `/data/docker`.

## Deploy a Compose app

Open Applications → New Compose stack, enter a short stack name, paste a `compose.yaml` file, then deploy. A Compose stack can start multiple containers and their networks/volumes together. Use Refresh to see the containers reported by Docker.

Only deploy images and Compose files from sources you trust. A Compose file can mount host paths, expose network ports, and request elevated container privileges.

## Registry sources

The search box currently queries Docker Hub. You can pull any OCI image by its complete reference, for example:

```text
nginx:stable
ghcr.io/owner/project:latest
 quay.io/organization/image:tag
 registry.example.net/team/service:1.2
```

Private registries may require credentials; the dashboard does not yet include a registry credential vault. Authenticate from the local terminal using Docker's supported login command before deploying private images.

## Other NAS operating systems

- CasaOS and OpenMediaVault: Compose-based apps can normally be imported by copying their Compose YAML and checking volume paths, port conflicts, environment variables, and device mappings.
- Unraid: Docker container configuration can often be recreated as Compose, but Unraid XML templates are not directly installed.
- TrueNAS SCALE: app definitions based on Helm/Kubernetes are not directly compatible with this Docker Compose manager. Convert the workload to Compose where possible.
- Synology/QNAP: container images and standard Compose files are portable; vendor-specific app stores, permission models, and hardware integration are not.

This is image/runtime compatibility, not a promise that every third-party app will run on every CPU or kernel. ARM-only images will not run natively on this x86_64 build without emulation.

## Running many applications

Create a separate Compose stack per app or related group of services. All stacks share the same Docker daemon. Resource limits should be added to Compose definitions where supported. The first UI lists containers but does not yet have a full app catalog, per-container log viewer, update scheduler, or one-click rollback.
