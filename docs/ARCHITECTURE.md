# PureDisk Architecture & Safety Design

PureDisk is built as a strictly layered, safety-first Windows storage management and software audit application. Every system primitive in `src/core/` is completely decoupled from Electron so it can be audited, unit-tested, and run against isolated sandbox fixtures with zero side effects on real host drives.

## 1. High-Level Layered Architecture

```mermaid
flowchart TD
    UI["Renderer UI (React 19 + Tailwind CSS + Apple HIG Tokens)"]
    Preload["Locked-Down Preload Bridge (contextIsolation + sandbox)"]
    IPC["Electron Main Process & Validated IPC Layer"]
    Guard["Immutable PathSafetyGuard (Defense-in-Depth)"]
    Core["Pure Node.js Core Engine (src/core)"]
    Sandbox["Isolated Mock Sandbox (C_Mock / D_Mock / E_Mock)"]
    OS["Windows OS Interfaces (Read-Only Registry, Recycle Bin, UAC)"]

    UI -->|"window.puredisk typed calls"| Preload
    Preload -->|"ipcRenderer.invoke"| IPC
    IPC -->|"Validates payloads & Sandbox lock"| Guard
    IPC --> Core
    Core --> Guard
    Core -->|"Sandbox Mode"| Sandbox
    Core -->|"Production Mode"| OS
```

## 2. Core Safety Invariants

### 2.1 Immutable `PathSafetyGuard` (`src/core/safety/pathGuard.ts`)
Every path submitted for deletion passes independent main-process evaluation regardless of what the UI sends:

1. **Canonicalization & Normalization**: Resolves Windows paths via `path.win32.resolve`, strips trailing slashes, rejects empty strings, null bytes, wildcard characters (`*`, `?`), UNC paths (`\\server\share`), and raw Windows device paths (`\\.\PhysicalDrive0`).
2. **Drive Root & Top-Level Block**: Rejects `C:\`, `D:\`, `E:\` and exact top-level directories (`Windows`, `Program Files`, `ProgramData`, `Users`).
3. **Symlink & NTFS Junction Escape Defense**: Calls `lstatSync` + `realpathSync` to block symlinks/junctions pointing outside the sandbox or targeting protected OS/personal locations.
4. **Hard-Coded OS & Personal Data Deny Lists**:
   - OS core: `Windows\System32`, `SysWOW64`, `WinSxS`, `Boot`, `INF`, `Fonts`, `servicing`, `pagefile.sys`, `hiberfil.sys`, `swapfile.sys`, `Recovery`, `$Recycle.Bin`, `System Volume Information`.
   - Credentials & Secrets: `.ssh`, `.gnupg`, `.aws`, `.kube`, `.git`, Chrome/Edge/Firefox `Login Data`, `Cookies`, `Bookmarks`, `key4.db`, `.kdbx`, `.pem`, `.key`, `.env`, WeChat/QQ chat databases.
   - Personal Roots: `%USERPROFILE%`, `Desktop`, `Documents`, `Pictures`, `Videos`, `Music`, `OneDrive`.
5. **Custom User Whitelist**: Any user-added path and all its descendants are excluded during scans and blocked at deletion time.
6. **Hard Sandbox Jail (`sandboxRoots`)**: When Sandbox Mode is active, ANY path outside the isolated sandbox root is mathematically rejected (`OUTSIDE_SANDBOX`).

### 2.2 Read-Only Scanning & Explicit User Confirmation
- All scanning modules (`smartScanner.ts`, `spaceAnalyzer.ts`, `duplicateFinder.ts`, `appDiscovery.ts`, `leftoverScanner.ts`) operate strictly read-only.
- `CleanupExecutor.execute()` requires `confirmedByUser: true` and re-evaluates every target through `PathSafetyGuard`.

### 2.3 Recoverable Deletion, Audit Trail & One-Click Restore
- **Default**: Windows Recycle Bin (`shell.trashItem` in Electron; `Microsoft.VisualBasic.FileIO.FileSystem` fallback in pure Node).
- **Optional Quarantine Vault**: Atomically relocates targets into PureDisk's local vault with batch/record manifests for instant cross-drive restoration.
- **Dry-Run Mode**: Exercises full safety verification and logs simulated outcomes with zero filesystem writes.
- **Audit Log (`puredisk-audit.jsonl`)**: Append-only JSONL history supporting JSON export and one-click restore via `RestoreService` (which refuses to clobber existing files at the target destination).

### 2.4 Surgical Ghost Uninstall Policy (Zero Bulk Registry Cleaners)
- `appDiscovery.ts` enumerates Win32 Uninstall hives (`HKLM`, `WOW6432Node`, `HKCU`) and Microsoft Store (`Get-AppxPackage`) using strictly read-only PowerShell queries.
- Ghost Entry detection verifies on-disk existence of `InstallLocation`, `DisplayIcon`, and parsed `UninstallString` executables.
- `ghostEntryManager.ts` is the **sole audited module** permitted to remove a verified orphaned Ghost Uninstall subkey: it enforces an immutable 3-prefix Uninstall allowlist, re-verifies on disk that the app is still absent, exports a mandatory `.reg` backup via absolute `%SystemRoot%\System32\reg.exe` (aborting if export fails), logs a restorable Audit Log record, and supports one-click `.reg` restoration.
- Leftover scanning inspects only filesystem locations (`AppData\Local`, `AppData\LocalLow`, `AppData\Roaming`, `ProgramData`) with CamelCase word-set matching, cross-app collision rejection, and a shared-vendor exclusion list.

### 2.5 Command-Injection-Free OS Interop & On-Demand UAC
- PureDisk ships with `requestedExecutionLevel: asInvoker` (least privilege).
- Elevation is triggered strictly on explicit user action via `Start-Process -Verb RunAs`.
- Every `powershell.exe` invocation uses static scripts with `execFile(..., { shell: false })` and passes dynamic values exclusively via environment variables (`$env:PUREDISK_*`) — never string interpolation.

## 3. Algorithms & Performance Highlights

- **3-Stage Duplicate Detection (`duplicateFinder.ts`)**:
  1. Group files by exact byte size (eliminates ~95%+ unique files with zero content reads).
  2. Compute 8KB head + 8KB tail SHA-256 partial fingerprint for size-colliding buckets.
  3. Stream full SHA-256 hash verification for guaranteed byte-for-byte equality; auto-marks oldest/shortest path as `recommendedKeep: true`.
- **Interactive Space Lens (`spaceAnalyzer.ts` + `TreemapChart.tsx`)**:
  - Depth-bounded recursive tree scan with flat sub-tree roll-up so parent sizes remain accurate while keeping UI responsive.
  - Binary-slice proportional treemap paired with an accessible sorted tree table and breadcrumb drill-down.
