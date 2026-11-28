# TernOS cloud-build failure fix

This update fixes the exact failure from GitHub Actions run 46166994213.

## Root cause

The Buildroot 2026.08.2 compatibility layer marks `BR2_PACKAGE_CURL` as a legacy symbol. It sets `BR2_LEGACY=y`, so the subsequent `make` stops with:

```
Makefile.legacy:9: *** "You have legacy configuration in your .config! Please check your configuration.".  Stop.
```

The TernOS defconfig now uses the current options:

```
BR2_PACKAGE_LIBCURL=y
BR2_PACKAGE_LIBCURL_CURL=y
```

The build workflow also checks the generated `.config` for `BR2_LEGACY=y` before starting the long compile, so future legacy-option regressions fail with a direct explanation.

## Workflow runtime updates

The build workflow now uses current Node.js 24-compatible official actions:

- `actions/checkout@v7`
- `actions/cache@v6`
- `actions/upload-artifact@v7`
- `actions/download-artifact@v8`

## Apply to your clone

From the root of your local `ternOS` repository:

```bash
git apply TernOS-cloud-build-fix.patch
git diff --check
git add .github/workflows/build-iso.yml tern-external/configs/tern_x86_64_defconfig
git commit -m "Fix Buildroot legacy curl configuration"
git push origin main
```

A push to `main` that changes either file automatically starts **Build TernOS ISO**. Open the Actions tab to inspect it. A successful run publishes `ternos-x86_64-iso`; a failed run uploads `ternos-build-diagnostics`.

You can alternatively copy the two updated files in this archive over the matching paths in your clone, then commit and push them.
