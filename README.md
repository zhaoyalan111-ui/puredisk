<div align="center">
  <img src="assets/icon.svg" alt="PureDisk Logo" width="96" height="96" />
  <h1>PureDisk</h1>
  <p><strong>Apple-inspired, safety-first Windows multi-drive disk cleaner, visual space analyzer, and ghost-app uninstaller.</strong></p>
  <p>
    <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20(x64)-0071E3?style=flat-square" alt="Platform" />
    <img src="https://img.shields.io/badge/License-MIT-30D158?style=flat-square" alt="MIT License" />
    <img src="https://img.shields.io/badge/Registry%20Policy-No%20Bulk%20Cleaner%20%7C%20.reg%20Backup-1D1D1F?style=flat-square" alt="Registry Policy" />
    <img src="https://img.shields.io/badge/Telemetry%20%26%20Ads-Zero-30D158?style=flat-square" alt="Zero Ads" />
    <img src="https://img.shields.io/badge/Stack-Electron%20%2B%20React%20%2B%20TypeScript-0A84FF?style=flat-square" alt="Stack" />
  </p>
</div>

---

## Why PureDisk?

Most Windows cleaners either bury users under fear-mongering ads and risky "1-click registry optimizers", or leave users guessing which files on `C:`, `D:`, and `E:` are actually safe to delete. Meanwhile, Windows' built-in **Apps & Features** routinely displays orphaned "ghost" software entries long after the app was deleted.

**PureDisk** combines the clean spatial aesthetics of **Apple HIG** with **defense-in-depth filesystem safety**:

| Capability | PureDisk | Windows Built-in Settings | Typical Antivirus / PC Cleaners |
| :--- | :---: | :---: | :---: |
| **Multi-Drive Support (`C:` / `D:` / `E:` / Custom)** | Full | Limited | Mostly `C:` focused |
| **Tri-Zone Risk Classification (Safe / Review / Locked)** | Clear & Explainable | Flat list | Opaque "Junk" score |
| **Developer Artifact Cleanup (`node_modules`, `target`, `__pycache__`)** | Built-in | None | None |
| **3-Stage Exact SHA-256 Duplicate Finder** | Built-in | None | Often paywalled |
| **Interactive Treemap + Drill-Down Space Lens** | Built-in | Basic bars | Rarely included |
| **Ghost Software Entry Detection + File Leftover Hunter** | Built-in | Shows stale ghosts | Aggressive / opaque |
| **Zero Ads, Zero Telemetry, Zero Risky Registry Tweaks** | Guaranteed | Partial | Rarely |
| **Default Recycle Bin + Quarantine Vault + Audit Log & Restore** | Full | Partial | Rarely reversible |
| **Isolated Sandbox Demo Mode (`C_Mock / D_Mock / E_Mock`)** | Built-in | None | None |

---

## Visual Tour

### Storage Overview (Apple Light & Space Gray Dark)
<p align="center">
  <img src="docs/screenshots/01-dashboard-light.png" alt="PureDisk Dashboard Light Mode" width="49%" />
  <img src="docs/screenshots/06-dashboard-dark-en.png" alt="PureDisk Dashboard Dark Mode English" width="49%" />
</p>

### Tri-Zone Smart Cleaner & Interactive Space Lens
<p align="center">
  <img src="docs/screenshots/02-cleaner-light.png" alt="Tri-Zone Smart Cleaner" width="49%" />
  <img src="docs/screenshots/03-space-lens-light.png" alt="Interactive Space Lens Treemap" width="49%" />
</p>

### Next-Gen Ghost-App Uninstaller & Audit / Recovery Center
<p align="center">
  <img src="docs/screenshots/04-uninstaller-dark.png" alt="Next-Gen App Uninstaller with Ghost Detection" width="49%" />
  <img src="docs/screenshots/05-audit-restore-light.png" alt="Audit Log and One-Click Restore Center" width="49%" />
</p>

---

## Core Features

1. **Multi-Drive Storage Overview**: Real-time capacity telemetry, volume health status, and macOS-inspired segmented storage breakdown bars across `C:`, `D:`, `E:`, and external volumes.
2. **Tri-Zone Intelligent Classification**:
   - **Safe Zone (Green)**: Windows/User temp files, update download caches, DirectX shader caches, crash dumps, thumbnail caches, and static browser caches (passwords, cookies, and bookmarks are strictly excluded).
   - **Review Zone (Amber)**: Large file auto-categorizer (installers, videos, archives, ISOs/VHDX, AI models), dormant developer artifacts (`node_modules`, `__pycache__`, Rust `target`, `pip`/`npm`/`gradle` caches), and a 3-stage exact SHA-256 duplicate finder that preserves one original copy.
   - **Protected Zone (Red · Read-Only)**: Explicitly showcases why `Windows\System32`, `WinSxS`, `pagefile.sys`, `Documents`, `.ssh`, and browser credential stores are permanently locked by the engine.
3. **Interactive Space Lens**: Proportional treemap paired with an accessible sorted folder table and breadcrumb drill-down across any drive or custom directory.
   - **Smart Verdict Advisor**: Automatically classifies old installers, already-extracted archives, rebuildable dev caches, and personal media with plain-language impact explanations and one-click recommended cleanup.
4. **Next-Gen Software Uninstaller & Surgical Ghost Remover**:
   - Discovers Win32 (`HKLM`, `WOW6432Node`, `HKCU`) and Microsoft Store (`AppX`) apps in read-only mode.
   - Automatically verifies install folders and uninstaller binaries on disk to flag **Ghost Entries** and **Broken Uninstallers**, with **one-click Ghost Entry removal backed by mandatory `.reg` export & restore** (strictly confined to single Uninstall subkeys — zero risky bulk registry cleaners).
   - Hunts leftover and orphaned directories in `AppData` / `ProgramData` using CamelCase word-set matching and cross-app collision guards.
5. **Audit Log & One-Click Restore**:
   - Every cleanup, dry-run simulation, and restoration is persisted in JSONL (`puredisk-audit.jsonl`) with JSON export.
   - One-click restore for both **PureDisk Quarantine Vault** and **Windows Recycle Bin** items without overwriting newer files.
6. **On-Demand UAC & Isolated Sandbox Mode**:
   - Runs as a standard user (`asInvoker`) by default and elevates via Windows UAC only when explicitly requested.
   - Built-in **Sandbox Demo Mode** generates mock `C:`, `D:`, and `E:` volumes inside `%TEMP%` with a hard `PathSafetyGuard` jail so anyone can safely test scanning, cleaning, and restoring without touching real host drives.

---

## Safety Architecture

PureDisk treats accidental data loss as a P0 security vulnerability. See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) and [SECURITY.md](./SECURITY.md) for the full design.

```mermaid
flowchart LR
    A["React Renderer UI"] -->|"Typed Preload Bridge"| B["Validated Electron Main IPC"]
    B --> C["Immutable PathSafetyGuard"]
    C -->|"Canonicalize · Symlink/Junction Check · Deny Lists · Sandbox Jail"| D["CleanupExecutor"]
    D -->|"Default"| E["Windows Recycle Bin"]
    D -->|"Optional"| F["Quarantine Vault"]
    D -->|"Simulation"| G["Dry-Run (Zero Disk Writes)"]
    D --> H["AuditLogger (JSONL) + RestoreService"]
```

---

## Installation

### Download Pre-built Windows Releases
Download either build from the [GitHub Releases](../../releases) page:
- **Installer**: `PureDisk-1.0.0-Setup-x64.exe` (NSIS installer with custom directory & Start Menu shortcut)
- **Portable**: `PureDisk-1.0.0-Portable-x64.exe` (single-file portable executable, zero installation required)

### Build From Source

**Prerequisites**: Windows 10/11 (x64) and Node.js 20+.

```bash
# 1. Clone repository
git clone https://github.com/zhaoyalan111-ui/puredisk.git
cd puredisk

# 2. Install dependencies
npm install

# 3. Launch in development mode (optional: switch on Sandbox Mode in Settings!)
npm run dev

# 4. Run full typecheck, sandboxed unit/security tests, and privacy audit
npm run typecheck
npm test
npm run audit:privacy

# 5. Build Windows NSIS installer & Portable executable (outputs to release/)
npm run dist:win
```

---

## Project Structure

```text
puredisk/
├── .github/workflows/       # CI (typecheck, sandbox tests, privacy audit) & Release pipelines
├── assets/                  # Apple-style squircle SVG/PNG/ICO app icons
├── docs/
│   ├── ARCHITECTURE.md      # Layered design & safety invariants
│   └── screenshots/         # Real rendered application screenshots
├── scripts/
│   ├── build-electron.mjs   # esbuild main & preload bundler
│   ├── generate-icons.mjs   # Zero-native-dep PNG/ICO generator
│   └── privacy-audit.mjs    # Pre-publish secret, email & local path leak detector
├── src/
│   ├── shared/              # Shared TypeScript contracts & formatters
│   ├── core/                # Pure, zero-Electron-dep testable engine
│   │   ├── safety/          # Immutable PathSafetyGuard
│   │   ├── drives/          # Multi-drive telemetry + sandbox volumes
│   │   ├── scanner/         # Tri-Zone SmartScanner, SpaceAnalyzer, 3-stage DuplicateFinder
│   │   ├── uninstaller/     # Read-only app discovery, Ghost detector, file-only leftover hunter
│   │   ├── cleaner/         # CleanupExecutor, AuditLogger, RestoreService
│   │   ├── system/          # Windows UAC on-demand elevation
│   │   └── sandbox/         # Isolated mock C/D/E fixture builder
│   ├── main/                # Hardened Electron main process & validated IPC handlers
│   ├── preload/             # Minimal contextBridge API
│   └── renderer/            # React 19 + Tailwind CSS + Apple HIG components & 6 views
└── tests/                   # 100% sandboxed Vitest unit & security test suites
```

---

## License

Released under the [MIT License](./LICENSE).
