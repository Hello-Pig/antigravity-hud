<div align="center">

<img src="./logo.svg" width="56" height="56" alt="Antigravity HUD Logo" />

# Antigravity HUD

**贴合 Antigravity 输入框正下方的轻量级原生感状态 HUD：实时速度表、上下文占用、一键 `/compact` 与额度监控。**

[English](./README.md) · [简体中文](./README.zh-CN.md)

[![CI](https://github.com/Hello-Pig/antigravity-hud/actions/workflows/ci.yml/badge.svg)](https://github.com/Hello-Pig/antigravity-hud/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![Node.js 22.x (22.13.0+) 或 24.x](https://img.shields.io/badge/Node.js-22.x%20%2822.13.0%2B%29%20%7C%2024.x-339933.svg)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/零外部依赖-0-0ea5e9.svg)](#架构与隐私说明)

<br />

<img src="./docs/assets/preview-states.zh-CN.png" width="840" alt="Antigravity HUD 多状态预览：浅色/深色主题、高速吐字、高上下文 /compact 预警、压缩后估算与中英双语" />

</div>

---

## 核心特性

- **实时吐字速度表（`tok/s`）** — 260° 汽车仪表风格刻度盘（`0–1600 tok/s`），采用非对称阻尼弹簧物理动效（静置自动休眠并支持 `prefers-reduced-motion`），新对话首轮支持 `生成中…` 状态提示，悬浮或点击钉住可同时查看纯吐字速度（不含 TTFT）、含首字总速度与耗时拆分。
- **输入框内联上下文指示器 + 一键 `/compact`** — 拟物折角纸张图标直接嵌入输入框底栏发送按钮左侧（4 行从上到下、从左到右按 5% 步进填充），支持 `/compact` 后待校准估算（`≈xx%`）与异常超窗保护。占用达到 `>=85%` 时出现独立的 `/compact` 快捷按钮：点击会在输入框开头自动插入 `[/compact](slashCommand;compact)` 指令（保留已有草稿，无法写入时自动回退为复制到剪贴板）。
- **会话与缓存统计** — 展示对话轮数、Prompt 缓存命中率、累计输入/缓存/思考/回复 Token 拆解，以及估算的 5 分钟缓存保活窗口倒计时。
- **5h 与本周额度胶囊 + 重置后自动接力** — 紧凑的 5 小时剩余额度胶囊（含 1% 精度底部微进度条）+ 并排周剩百分比；浮层展示全模型池剩余进度，内置默认关闭的**重置后自动接力**面板：仅监听已使用模型池的真实 5h `resetTime`，在设定的活跃时段内到点自动通过本机官方 `agentapi` 复用专属预热对话、选用该池最轻量可用模型无缝续开下一轮 5 小时窗口，绝不主动开启未使用的模型池。
- **跟随宿主语言与深浅主题调色** — 默认自动同步 Antigravity 当前界面语言（按 `chrome.i18n.getUILanguage()` → `<html lang>` → `navigator.language` 实时跟随，中文系显示中文、英语及其他语言优雅回退为英文），可在额度浮层底部随时切换 `自动 / 中文 / EN`（持久化保存至 `localStorage`），并为浅色与深色模式分别配置了高对比度语义色阶。
- **低开销与温和请求策略** — 零 npm 外部依赖，双 Shadow DOM + 顶层 Popover 完全隔离宿主样式；配额查询采用 5 分钟静默 TTL + 10 秒尾随防抖事件刷新，窗口隐藏时自动暂停一切读写与推送。

---

## 交互浮层预览

鼠标悬浮任意指标即可预览详情，点击可钉住浮层：

<p align="center">
  <img src="./docs/assets/preview-popovers.zh-CN.png" width="860" alt="吐字速度、会话缓存窗口与上下文拆解浮层" />
</p>

<p align="center">
  <img src="./docs/assets/preview-quota-warmup.zh-CN.png" width="840" alt="模型剩余额度浮层、可折叠重置后自动接力配置面板与深色模式" />
</p>

---

## 环境要求与平台支持

| 平台 | HUD 注入与指标读取 | 冷启动自动带参重拉 |
| :--- | :--- | :--- |
| **macOS** | 完整支持 | 支持（可选关闭） |
| **Windows** | 支持（需手动带 `--remote-debugging-port=0` 启动 Antigravity） | 需手动带参启动 |
| **Linux** | 支持（需手动带 `--remote-debugging-port=0` 启动 Antigravity） | 需手动带参启动 |

- **Node.js 22.x（最低 22.13.0）或 Node.js 24.x**（使用内置 `node:sqlite` 与原生 `WebSocket` / `fetch`，无需 `npm install`）。

---

## 安装与启用

### 方式一（推荐）：让 Antigravity Agent 自动安装

复制下方提示词，直接粘贴发送到 **Antigravity** 对话框，Agent 会自动完成环境检查、克隆安装、校验、调试端口检测，并给出插件一键启用入口：

```text
帮我安装并配置 Antigravity HUD 插件（仓库地址：https://github.com/Hello-Pig/antigravity-hud.git）：
1. 检查本机 Node.js 版本（需要 22.13.0+ 的 22.x，或 24.x）。
2. 将仓库克隆到 Antigravity 的全局插件目录（macOS/Linux 为 ~/.gemini/config/plugins/antigravity-hud，Windows 为 %USERPROFILE%\.gemini\config\plugins\antigravity-hud）；若目录已存在且工作区干净，直接执行 `git pull --ff-only` 更新。
3. 在插件目录运行 `npm run check` 确认本机环境校验通过。
4. 检查本机 Antigravity 的调试端口文件（`DevToolsActivePort`）是否已就绪；若未开启，告诉我对应系统的 `--remote-debugging-port=0` 启动命令。
5. 不要手动修改 `~/.gemini/config/config.json`，请直接给我插件启用入口 `[Antigravity HUD](customization://antigravity-hud)` 让我一键开启；开启后再帮我检查 `~/.gemini/antigravity/sidecar_data/antigravity-hud/hud/logs/sidecar.log` 确认 HUD 已成功挂载。
```

然后点开 Agent 给出的 **Antigravity HUD** 入口并启用插件即可（如下图所示）：

<p align="center">
  <img src="./docs/assets/guide-enable.png" width="840" alt="在 Customizations → Installed → Plugins 中找到 Antigravity HUD 并点击 Enable 启用" />
</p>

### 方式二：手动安装

#### 第一步：克隆到插件目录

将仓库克隆到 Antigravity 的全局用户插件目录，Antigravity 会自动发现该目录下的插件：

```bash
# macOS / Linux
git clone https://github.com/Hello-Pig/antigravity-hud.git ~/.gemini/config/plugins/antigravity-hud
```

```powershell
# Windows (PowerShell)
git clone https://github.com/Hello-Pig/antigravity-hud.git "$env:USERPROFILE\.gemini\config\plugins\antigravity-hud"
```

#### 第二步：在 Antigravity 中启用

1. 点击左侧边栏的 **Customizations**（位于 **Automations** 正下方）。
2. 在页面右上角切换到 **Installed** 标签。
3. 在 **Plugins** 列表中找到 **Antigravity HUD**（深炭黑悬浮弧图标）；如果名称右侧显示 **Disabled**，点击右侧 **⋮** 菜单选择 **Enable**（或点进卡片开启开关）即可启用。

#### 第三步：首次生效说明

- **macOS**。如果 Antigravity 启动时没有可用的调试端口、也未带启动参数，且自动重启已开启、未触发重试限制，HUD 可在启动后的 45 秒内带参重启应用。若需手动启动，请彻底退出 Antigravity 后运行以下命令。

  ```bash
  open -a Antigravity --args --remote-debugging-port=0
  ```

- **Windows（PowerShell）**。彻底退出 Antigravity，把示例路径替换为本机已安装的 Antigravity 可执行文件的完整路径，再运行以下命令。

  ```powershell
  & 'C:\path\to\Antigravity.exe' '--remote-debugging-port=0'
  ```

- **Linux**。彻底退出 Antigravity，把示例路径替换为本机已安装的 Antigravity 可执行文件的完整路径，再运行以下命令。

  ```bash
  "/absolute/path/to/antigravity" --remote-debugging-port=0
  ```

### 为什么需要 `--remote-debugging-port=0`？

Antigravity HUD 通过 Electron 本机调试端口（`DevToolsActivePort`）向渲染进程挂载独立的 Shadow DOM 状态栏，全程不修改 Antigravity 应用本体文件。

### 可选环境变量配置

| 环境变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `ANTIGRAVITY_HUD_AUTO_RELAUNCH` | 开启（`1`） | 设为 `0`、`false`、`off` 或 `no` 即可关闭 macOS 冷启动自动重拉。 |
| `ANTIGRAVITY_HUD_AUTO_WARMUP` | 允许（`1`） | 设为 `0`、`false`、`off` 或 `no` 即可彻底禁用「重置后自动接力」功能。 |
| `ANTIGRAVITY_HUD_UPDATE_CHECK` | 开启（`1`） | 设为 `0`、`false`、`off` 或 `no` 即可关闭 GitHub 新版本检查。 |
| `ANTIGRAVITY_APP_PATH` | `/Applications/Antigravity.app` | 若 Antigravity 安装在非默认目录（如 `~/Applications/`），可指定 `.app` 路径。 |

也可以在 `~/.gemini/antigravity/sidecar_data/antigravity-hud/hud/data/relaunch_state.json` 中将 `"autoRelaunch"` 设为 `false` 持久化关闭。

### 升级更新

插件默认每 12 小时最多静默检查一次 GitHub Releases（可通过 `ANTIGRAVITY_HUD_UPDATE_CHECK=0` 关闭）。检测到新版本时，主栏额度段右侧会出现一枚微弱提示点，打开额度浮层即可点击 **「立即更新」**（标准 `git clone` 自动快进拉取并平滑重启 Sidecar，版本目录软链接模式则克隆新 tag 并原子切换软链接）。

你也可以随时在插件目录手动拉取最新代码，然后到 **Customizations → Installed** 中将 **Antigravity HUD** 关闭再重新开启热重载：

```bash
# macOS / Linux
git -C ~/.gemini/config/plugins/antigravity-hud pull --ff-only
```

```powershell
# Windows (PowerShell)
git -C "$env:USERPROFILE\.gemini\config\plugins\antigravity-hud" pull --ff-only
```

### 故障排查

如果启用后界面没有出现 HUD，可先查看 sidecar 日志定位原因：

```bash
tail -n 30 ~/.gemini/antigravity/sidecar_data/antigravity-hud/hud/logs/sidecar.log
```

| 日志状态 | 含义与处理方式 |
| :--- | :--- |
| `status=port-missing` / `cdp-unreachable` | Antigravity 启动时未开启 `--remote-debugging-port=0`。请彻底退出后按第三步带参重启。 |
| `status=no-page` | 渲染页来源与本地 hub 声明不匹配，日志会列出 `accepted` 与 `seen` 来源；若刚升级过 Antigravity，请拉取本插件最新版本。 |
| `status=ok pages=1 mounted=0` | 已连上页面但未找到输入框 DOM（例如当前处于无输入框页面，或 Antigravity 新版本改动了界面结构）。 |
| `quota status=http-...` / `network-error` | 本机 Language Server 额度接口返回异常或暂不可达；插件会自动重试，恢复后会记录 `quota status=ok`。 |

### 卸载

1. 在 Antigravity 的 **Plugins Manager** 中关闭或卸载 **Antigravity HUD**。
2. 如需彻底清理，删除 `~/.gemini/config/plugins/antigravity-hud`。

---

## 架构与隐私说明

**本地优先、零数据采集上报、可选只读版本检查。**

- **对话指标读取**（`sidecars/hud/metrics_reader.mjs`）：通过 Node 内置 `node:sqlite` 以**只读模式**解析本机 `~/.gemini/antigravity/conversations/*.db`。
- **额度查询**（`sidecars/hud/quota_client.mjs`）：仅调用**本机** Antigravity Language Server（`http://127.0.0.1:<port>/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary`），使用宿主注入的 `ANTIGRAVITY_LS_ADDRESS` 与 `ANTIGRAVITY_CSRF_TOKEN`，绝不将指标或额度上传到外部服务器。
- **重置后自动接力**（`sidecars/hud/auto_warmup.mjs`）：**默认关闭**。仅在用户于额度浮层中主动开启后，监听活跃池的本机 `resetTime`，通过本机 `~/.gemini/antigravity/bin/agentapi` 与 `GetUserStatus` 动态选出的同池最轻量模型完成接力，绝不访问外部服务。
- **新版本检查与一键更新**（`sidecars/hud/auto_updater.mjs`）：每 12 小时最多向 `https://github.com/Hello-Pig/antigravity-hud/releases/latest` 发起一次只读 `HEAD` 请求读取 302 跳转版本号（不上传任何本机信息、离线静默跳过，可通过 `ANTIGRAVITY_HUD_UPDATE_CHECK=0` 关闭）；代码更新仅在用户主动点击「立即更新」后执行。
- **页面注入**（`sidecars/hud/bar_injector.mjs`）：仅校验并连接本机 `127.0.0.1` 的 Antigravity 渲染页，UI 完全隔离在 `#antigravity-hud-host` 与 `#antigravity-hud-ctx` 两个 Shadow DOM 内。

```text
antigravity-hud/
├── plugin.json                    # 插件元信息
├── logo.svg                       # 插件图标
├── sidecars/hud/
│   ├── sidecar.json               # 无界面后台 sidecar 配置
│   ├── server.mjs                 # sidecar 主入口与载荷编排
│   ├── bar_injector.mjs           # 本机 CDP 注入器与来源校验
│   ├── hud_runtime.mjs            # 页面内 Shadow DOM HUD 运行时
│   ├── metrics_reader.mjs         # 只读 SQLite + Protobuf 指标解析
│   ├── quota_client.mjs           # 5 分钟 TTL + 10 秒防抖的本机配额客户端
│   ├── auto_warmup.mjs            # 可选的 5h 重置后自动接力控制器
│   ├── auto_updater.mjs           # 只读 GitHub 版本检查与一键更新器
│   └── auto_relaunch.mjs          # macOS 可选冷启动带参重拉控制器
└── tests/                         # 原生 node:test 测试套件（含真 DOM 冒烟测试）
```

---

## 开发与测试

无需构建与安装依赖，直接运行：

```bash
npm run check   # 语法检查所有 sidecar 模块
npm test        # 运行全部单元测试
```

---

## 免责声明

- 本项目为**非官方第三方开源插件**，与 Google 无任何隶属或背书关系。
- 不修改 Antigravity 应用二进制文件，不绕过任何鉴权或额度限制，不收集或上传任何用户数据。
- 由于依赖 Antigravity 内部 DOM 结构、本地 SQLite 表结构及本地 Language Server 接口，Antigravity 后续版本更新可能导致短暂失效，需要跟随适配。

## 开源协议

[MIT](./LICENSE) © 2026 Hello-Pig
