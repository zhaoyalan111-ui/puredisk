# Contributing to PureDisk

Thank you for your interest in contributing to PureDisk!

## Development Prerequisites

- Windows 10/11 (x64)
- Node.js 20+ (tested on Node 22 and 24)

## Local Setup

```bash
npm install
npm run dev
```

## Safety Rule for Contributors

**Never test destructive cleanup logic against real system drives.**
Always use PureDisk's isolated Sandbox Demo environment (`src/core/sandbox/mockSandbox.ts`) or automated Vitest fixtures (`npm test`), which lock `PathSafetyGuard` inside a temporary sandbox root.

## Pre-PR Verification Checklist

Before opening a pull request, ensure all checks pass locally:

```bash
npm run typecheck
npm test
npm run audit:privacy
npm run build
```

## Code Style & Architecture Guidelines

- Keep all filesystem, scanning, safety, and uninstall logic inside `src/core/` with zero Electron imports so it remains unit-testable in pure Node.js.
- Never interpolate user or filesystem paths into shell or PowerShell command strings — always pass values via environment variables or argument arrays with `shell: false`.
- Keep all UI strings synchronized between `zh-CN` and `en-US` in `src/renderer/i18n/locales.ts`.
