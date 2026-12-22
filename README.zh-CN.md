<div align="center">
  <img src="assets/icon.svg" alt="PureDisk 图标" width="96" height="96" />
  <h1>PureDisk</h1>
  <p><strong>Apple 级极简美学、安全优先的 Windows 全盘智能清理、空间透视与幽灵软件卸载工具。</strong></p>
  <p>
    <a href="./README.md">English</a> · <strong>简体中文</strong>
  </p>
  <p>
    <img src="https://img.shields.io/badge/系统支持-Windows%2010%2F11%20(x64)-0071E3?style=flat-square" alt="系统支持" />
    <img src="https://img.shields.io/badge/开源协议-MIT-30D158?style=flat-square" alt="MIT 协议" />
    <img src="https://img.shields.io/badge/注册表策略-拒绝全盘清理%20%7C%20幽灵移除带备份-1D1D1F?style=flat-square" alt="注册表策略" />
    <img src="https://img.shields.io/badge/广告与遥测-零植入-30D158?style=flat-square" alt="零广告" />
    <img src="https://img.shields.io/badge/技术栈-Electron%20%2B%20React%20%2B%20TypeScript-0A84FF?style=flat-square" alt="技术栈" />
  </p>
</div>

---

## 为什么做 PureDisk？

传统杀毒软件自带的清理工具往往充斥弹窗广告与高危「一键注册表清理」，只给出一串模糊的垃圾数字，让人根本分不清 **到底什么该删、什么绝对不能删**；而 Windows 自带的「应用和功能」卸载列表经常残留大量早就从硬盘删除的 **「幽灵软件」**，越用越乱。

**PureDisk** 参考了 Apple HIG 设计规范与 BCUninstaller、FluentCleaner、Pearcleaner、Czkawka 等顶流开源工具的工程理念，主打 **透明、克制、可逆、全盘掌控**：

| 核心能力 | PureDisk | Windows 自带设置 | 常见杀毒/管家清理工具 |
| :--- | :---: | :---: | :---: |
| **全盘多分区支持（C / D / E 及任意目录）** | 完整支持 | 能力有限 | 多偏重 C 盘 |
| **三色安全风险分区（安全 / 确认 / 锁定保护）** | 清晰透明+白话原因 | 扁平列表 | 黑盒「垃圾评分」 |
| **开发者垃圾专项（`node_modules` / `target` / `__pycache__`）** | 原生内置 | 无 | 无 |
| **三阶段精确 SHA-256 重复文件查重** | 原生内置 | 无 | 常需付费会员 |
| **交互式矩形树图（Treemap）+ 逐层空间透视** | 原生内置 | 简陋进度条 | 较少内置 |
| **幽灵软件自动标红 + AppData 文件残留扫描** | 原生内置 | 残留大量幽灵项 | 黑盒且易误删 |
| **零广告、零弹窗、暂不碰高危注册表修改** | 严格保证 | 部分支持 | 极少保证 |
| **默认回收站 + 隔离区保险库 + 操作日志一键恢复** | 完整闭环 | 局部支持 | 极难撤回 |
| **隔离沙盒模拟盘（零风险全流程测试与演示）** | 原生内置 | 无 | 无 |

---

## 软件界面截图

### 全盘存储总览（Apple 浅色磨砂 & 深空灰暗黑双模式 + 中英双语）
<p align="center">
  <img src="docs/screenshots/01-dashboard-light.png" alt="全盘存储总览浅色模式" width="49%" />
  <img src="docs/screenshots/06-dashboard-dark-en.png" alt="全盘存储总览深空灰英文模式" width="49%" />
</p>

### 三色安全分区智清 & 交互式空间透视
<p align="center">
  <img src="docs/screenshots/02-cleaner-light.png" alt="三色安全分区智清" width="49%" />
  <img src="docs/screenshots/03-space-lens-light.png" alt="交互式空间透视树图" width="49%" />
</p>

### 次世代幽灵软件卸载器 & 审计日志与一键恢复中心
<p align="center">
  <img src="docs/screenshots/04-uninstaller-dark.png" alt="次世代软件卸载器深色模式" width="49%" />
  <img src="docs/screenshots/05-audit-restore-light.png" alt="审计日志与一键恢复" width="49%" />
</p>

---

## 核心功能一览

1. **全盘健康与存储总览**：实时监测 C / D / E 及所有已挂载分区容量、健康度与仿 macOS 分段分类条，支持一键发起全盘只读体检。
2. **三色安全分区智能清理**：
   - **安全清理区（绿）**：系统/用户临时目录、Windows 更新下载缓存、DirectX 着色器缓存、崩溃转储、缩略图缓存、浏览器静态缓存（严禁碰登录密码、Cookie 与书签）。
   - **建议确认区（黄）**：跨盘大文件自动分类（安装包 / 视频 / 压缩包 / 系统镜像 / AI 模型权重）、休眠开发者构建产物（`node_modules`、`__pycache__`、Rust `target`、`pip/npm/gradle` 缓存）以及三阶段 SHA-256 精确查重（智能保留原件）。
   - **系统保护区（红 · 只读锁定）**：透明展示 `Windows\System32`、`WinSxS`、`pagefile.sys`、个人文档、`.ssh` 与浏览器密码库为何被底层引擎永久锁定。
3. **交互式空间透视（Space Lens）**：矩形树图与可访问明细表联动，点击任意色块或文件夹逐层下钻，受保护系统目录自动锁定禁止删除。
   - **智能判定决策引擎**：自动识别已解压冗余压缩包、陈旧安装包、可重建开发缓存与个人媒体，给出白话「删除影响说明」并支持一键清理推荐项。
4. **次世代软件卸载器与幽灵条目安全移除**：
   - 聚合读取 Win32（`HKLM` / `WOW6432Node` / `HKCU`）与 Microsoft Store（AppX）应用。
   - **幽灵条目精准识别与可逆移除**：校验安装目录与卸载程序是否存在，支持在**强制导出 `.reg` 备份**后移除单条失效 `Uninstall` 子键，并可在日志中心一键恢复（坚决不做高危全盘注册表清理）。
   - **防撞车残留追踪**：采用驼峰分词与跨应用碰撞过滤排查 `AppData` / `ProgramData` 文件残留，绝不误伤同名/相似的其他游戏或软件。
5. **操作审计日志与一键恢复**：每次清理、演练与恢复均记录于本地 JSONL 日志，支持导出 JSON 与一键将回收站 / PureDisk 隔离区文件无损还原至原路径。
6. **UAC 按需提权与隔离沙盒模式**：
   - 默认以普通用户权限（`asInvoker`）运行，仅在用户主动点击时通过 Windows UAC 按需提权。
   - 内置 **沙盒模拟模式**，一键生成隔离的 `C_Mock / D_Mock / E_Mock` 模拟盘，底层硬锁路径护栏，可零风险测试完整扫描、清理与恢复流程。

---

## 安全防误删架构

PureDisk 将「防止误删系统文件与个人数据」视为最高优先级工程红线，详细设计见 [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) 与 [SECURITY.md](./SECURITY.md)：

```mermaid
flowchart LR
    A["React 渲染界面"] -->|"强类型 Preload 桥接"| B["Electron 主进程校验 IPC"]
    B --> C["不可变路径安全护栏 PathSafetyGuard"]
    C -->|"规范化 · 符号链接逃逸拦截 · 系统/隐私黑名单 · 沙盒围栏"| D["安全清理执行引擎"]
    D -->|"默认模式"| E["Windows 回收站"]
    D -->|"可选模式"| F["PureDisk 隔离区保险库"]
    D -->|"演练模式"| G["Dry-Run 零写入模拟"]
    D --> H["JSONL 审计日志 + 一键恢复服务"]
```

---

## 安装与使用

### 直接下载 Windows 可执行程序（推荐）
前往本仓库 [GitHub Releases](../../releases) 页面下载：
- **标准安装包**：`PureDisk-1.0.0-Setup-x64.exe`（支持自定义安装路径与开始菜单快捷方式）
- **免安装绿色版**：`PureDisk-1.0.0-Portable-x64.exe`（单文件双击即用）

### 从源码本地运行与构建

**环境要求**：Windows 10/11 (x64) 及 Node.js 20+。

```bash
# 1. 克隆项目
git clone https://github.com/zhaoyalan111-ui/puredisk.git
cd puredisk

# 2. 安装依赖
npm install

# 3. 开发模式启动（首次体验建议在设置中开启「沙盒模拟模式」）
npm run dev

# 4. 运行类型检查、全沙盒自动化测试与隐私防泄漏审计
npm run typecheck
npm test
npm run audit:privacy

# 5. 打包 Windows 安装包与绿色单文件版（产物输出至 release/ 目录）
npm run dist:win
```

---

## 开源目录结构

```text
puredisk/
├── .github/workflows/       # GitHub Actions 自动化测试与 Release 发版流水线
├── assets/                  # Apple 风格圆角矩形图标 (SVG / PNG / ICO)
├── docs/
│   ├── ARCHITECTURE.md      # 系统架构与纵深安全模型说明
│   └── screenshots/         # 真实软件运行截图
├── scripts/
│   ├── build-electron.mjs   # esbuild 主进程与预加载脚本打包器
│   ├── generate-icons.mjs   # 零原生依赖 PNG/ICO 图标生成器
│   └── privacy-audit.mjs    # 发布前密钥、邮箱与本机路径防泄漏扫描脚本
├── src/
│   ├── shared/              # 跨进程共享类型契约与格式化工具
│   ├── core/                # 纯 Node.js 核心引擎（零 Electron 依赖，便于独立测试）
│   │   ├── safety/          # 不可变路径安全护栏 PathSafetyGuard
│   │   ├── drives/          # 多盘符检测与沙盒模拟盘
│   │   ├── scanner/         # 三色智清扫描器、空间透视分析器、三阶段查重引擎
│   │   ├── uninstaller/     # 只读软件发现、幽灵条目识别、纯文件层残留扫描
│   │   ├── cleaner/         # 安全清理执行器、JSONL 审计日志、一键恢复服务
│   │   ├── system/          # Windows UAC 按需提权模块
│   │   └── sandbox/         # 隔离模拟盘 C/D/E 夹具生成器
│   ├── main/                # Electron 安全加固主进程与 IPC 处理器
│   ├── preload/             # 最小化 contextBridge 暴露层
│   └── renderer/            # React 19 + Tailwind CSS + Apple HIG 组件与 6 大视图
└── tests/                   # 100% 沙盒隔离的 Vitest 单元与安全测试套件
```

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源，欢迎 Star、Issue 与 Pull Request。
