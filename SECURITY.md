# Security Policy

## Safety-First Architecture

PureDisk is designed around strict defense-in-depth principles to prevent accidental deletion of operating system files or personal data:

1. **Read-Only Scanning by Default**: Scanning operations never modify, move, or delete files, folders, or Windows Registry entries.
2. **No Bulk Registry Cleaners — Surgical Ghost Removal Only**: PureDisk never performs risky system-wide registry sweeps (`HKCR`, `CLSID`, `SYSTEM`). Only individual verified orphaned Ghost Uninstall subkeys under strict allowlisted `Uninstall` prefixes can be removed, and every removal mandates exporting a restorable `.reg` backup file first (aborts automatically if backup fails).
3. **Immutable Path Safety Guard**: Every deletion target is canonicalized, checked against symlink/NTFS junction escape attacks via `lstat` + `realpath`, and validated against hard-coded OS and personal data deny lists before any file operation is permitted.
4. **Recoverable Deletion by Default**: Deletions route to the Windows Recycle Bin (or PureDisk's atomic Quarantine Vault) by default, backed by a persistent operation audit log and one-click restore flow.
5. **Least Privilege & On-Demand UAC**: PureDisk runs unprivileged (`asInvoker`) and elevates via Windows UAC only when the user explicitly requests it.
6. **IPC & Renderer Isolation**: Electron runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict Content-Security-Policy, and runtime validation on every IPC channel.

## Reporting a Vulnerability

If you discover a security bug or a path-guard bypass:

- Please **do not** open a public GitHub issue with exploit details.
- Report it privately via GitHub Security Advisories (`Security -> Advisories -> New draft security advisory`) in this repository.
- Include steps to reproduce (ideally using PureDisk's Sandbox Demo mode) and the affected version.
