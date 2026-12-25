# AGENTS.md — DevMap Build & Update Contract

## Critical Rule: Never stop at `npm run build` or `cargo check`

In this Tauri v2 desktop project:
- `npm run build` (`tsc && vite build`) **only updates `dist/`**. It does **NOT** rebuild `src-tauri/target/release/devmap.exe` (which the desktop shortcut `Desktop\DevMap.lnk` launches).
- `cargo check` **only type-checks Rust**. It does **NOT** produce or update the release executable.
- Running `npx tauri build` while `devmap.exe` is still open can fail or leave a stale executable locked on Windows.

## Mandatory Commands

After making ANY code change under `src/` or `src-tauri/`:

- **Rebuild, verify, and relaunch desktop app (recommended):**
  ```powershell
  npm run app:update
  ```
- **Rebuild and verify without relaunching:**
  ```powershell
  npm run app:build
  ```
- **Read-only freshness & embedded asset verification:**
  ```powershell
  npm run app:verify
  ```
- **Full release installers (`.msi` + NSIS `-setup.exe`):**
  ```powershell
  npm run app:bundle
  ```

## Do Not Break `beforeBuildCommand`

Keep `"build": "tsc && vite build"` in `package.json` unchanged because `src-tauri/tauri.conf.json` references `"beforeBuildCommand": "npm run build"`.

## Updating `devmap.json`

When completing a task and updating `devmap.json`, always run `npm run app:update` **FIRST**, then write your `devmap.json` update **AFTER** the new `devmap.exe` has launched. That prevents the closing old instance's `onCloseRequested` flush from overwriting your `devmap.json` changes, and lets the new instance's file watcher live-reload your update immediately.

## Build Fingerprint Verification

`src-tauri/build.rs` recursively tracks `../dist` and `icons/` and injects:
- `DEVMAP_DIST_HASH` (12-char FNV-1a hash of `dist/`)
- `DEVMAP_DIST_ENTRY` (main Vite JS asset name from `dist/index.html`)
- `DEVMAP_BUILD_TIME` (build timestamp)

The running desktop app displays a compact badge at the far right of the tab bar (`v<version> #<hash> <HH:MM>`). Hovering shows full metadata; clicking reveals the running `devmap.exe` in File Explorer.
