<div align="center">

<img src="./docs/images/hero-banner.jpg" alt="DevMap — Visual Project Navigator & AI Sandbox" width="100%" />

<br />

# DevMap — 可视化开发导航仪

**超轻量、纯本地、高颜值的 Windows 项目全景导航仪与灵感试错沙盘**  
基于 **Tauri v2 + React + Rust** 构建 · 天然适配 **Antigravity（反重力）、ChatGPT、DSH** 等 AI 开发工具

<p>
  <a href="https://github.com/Eir-studio/devmap/releases/latest">
    <img src="https://img.shields.io/badge/Release-v2.0.0-6366F1?style=for-the-badge" alt="Release v2.0.0" />
  </a>
  <img src="https://img.shields.io/badge/Platform-Windows%20x64-0EA5E9?style=for-the-badge" alt="Windows x64" />
  <img src="https://img.shields.io/badge/Built%20With-Tauri%20v2%20%2B%20Rust-F59E0B?style=for-the-badge" alt="Tauri v2 + Rust" />
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge" alt="MIT License" />
  </a>
</p>

<p>
  <a href="https://github.com/Eir-studio/devmap/releases/latest"><strong>⬇️ 下载 Windows 安装包（仅 ~2.3 MB）</strong></a>
  &nbsp;·&nbsp;
  <a href="#-核心特性">✨ 核心特性</a>
  &nbsp;·&nbsp;
  <a href="#-配合-ai-的推荐工作流">🤖 AI 协同工作流</a>
  &nbsp;·&nbsp;
  <a href="#-本地开发与打包">🛠️ 本地构建</a>
</p>

</div>

---

## 🖼️ 深色 / 浅色双主题预览

<div align="center">
  <img src="./docs/images/theme-showcase.jpg" alt="DevMap Dark and Light Theme Showcase" width="96%" />
</div>

- 默认**极简深色极客风**（护眼、状态高亮醒目），支持一键切换**清爽白板浅色风**；
- 浏览器风格**顶部多项目标签栏**，同时管理多个项目蓝图，重启自动恢复全部标签页；
- 流动光点无箭头连线：**空心入口圆环 → 流动光点曲线 → 实心出口圆点**，方向感清晰不拥挤。

---

## ✨ 核心特性

| 能力 | 亮点说明 |
| :--- | :--- |
| **🗺️ 空间画布悬浮岛与语义缩放（`spatial-ui`）** | Modern DevTools 风格悬浮顶岛、底部快捷 Dock、缩放/小地图悬浮岛；支持**三档语义缩放**（鸟瞰 / 标准 / 细节）、上下游依赖路径高亮、一键自动排版与 **40 步撤销/重做（`Ctrl+Z` / `Ctrl+Y`）**。 |
| **🧩 插件化架构与精简详情面板（`inspector-lite`）** | 基于 `src/plugins/registry.ts` 的模块化插件注册表，提供清爽直观的节点侧栏；支持在节点备注中**粘贴图片与灯箱预览（`note-images`）**。 |
| **✨ 进度状态与「推荐下一步」** | 支持 `未开始 / 进行中 / 已完成 / 卡住了` 4 种状态与待办小清单，自动高亮所有前置已完成、当前可立即推进的下一步模块。 |
| **🧪 灵感试错沙盘（实验分支）** | 从任意节点一键拉出橙色虚线「实验分支」尝试新想法——试成了**一键转正为主线**，试废了**一键折叠归档**，绝不污染主线计划。 |
| **📎 画布 ↔ 真实代码双向打通** | 每个卡片可挂载本地代码文件或文件夹，点击直接打开或在资源管理器中定位；发给 AI 时自动带上精准代码路径。 |
| **🤖 AI 提速协作引擎与全自动流程编排** | 新增 **`ai-prompt`** 提示词配置引擎、**`ui-motion-kit`** UI 风格与动效模组库（模板化选配、AI 自主决策与规范导出）以及实验性 **`auto-flow`** 全自动流程化开发编排器；配合 Rust 后台热监听，AI 更新 `devmap.json` 后画布**自动实时刷新**。 |
| **📦 节点模板库、剪贴板复用与新版图标** | 支持节点模板保存/搜索插入与跨画布复制粘贴，全面升级罗盘应用图标，并内置 `app:update` / `app:build` / `app:verify` / `app:bundle` 构建与内嵌资源指纹校验体系。 |
| **📤 一键高清导出** | 支持导出 **2K 高清 PNG 全景图**（自动适配深/浅色背景）以及带状态图标与待办清单的 **Markdown 路线图大纲**。 |

---

## 🤖 配合 AI 的推荐工作流

<div align="center">
  <img src="./docs/images/ai-workflow.jpg" alt="DevMap AI Collaboration Workflow" width="96%" />
</div>

1. **画蓝图**：在 DevMap 中拖出项目模块、依赖连线与实验分支，点击 **「保存」** 在项目根目录生成 `devmap.json`（仓库内已自带一份真实的 [`devmap.json`](./devmap.json) 示范文件）。
2. **发给 AI**：点击顶部 **「发给 AI 开发」** 或单个模块的 **「复制本模块给 AI 开发」**，自动复制蓝图路径、进度与关联代码路径，直接粘贴给 **Antigravity / DSH / ChatGPT**。
3. **实时同步**：AI 边写代码边更新 `devmap.json` 里的节点状态与待办清单，DevMap 桌面窗口自动实时刷新亮绿！

---

## 🛠️ 本地开发与打包

### 环境要求
- **Node.js** 20+
- **Rust** 1.77+（Windows 需安装 MSVC Build Tools 与 WebView2）

### 启动热更新开发环境
```bash
npm install
npm run tauri dev
```

### 一键编译、校验并更新本地桌面端（推荐）
```bash
npm run app:update   # 安全关闭旧窗口 -> 编译前后端 -> 校验内嵌资源指纹 -> 自动重开新版
npm run app:build    # 仅编译并校验 src-tauri/target/release/devmap.exe（不自动启动）
npm run app:verify   # 只读检查源码、dist、devmap.exe 与运行进程是否完全同步
```
> 注意：`npm run build` 仅构建前端 `dist/`，不会更新桌面端 `devmap.exe`；修改代码后请使用 `npm run app:update` 或 `npm run app:build` 确保产物完全同步。

### 打包 Windows 正式安装程序
```bash
npm run app:bundle
```
打包产物位于 `src-tauri/target/release/bundle/`（包含 `.exe` 与 `.msi` 安装程序，体积约 2~3 MB）。

---

## 👤 作者与开源协议

- 作者：**仙屿Eir**（[@Eir-studio](https://github.com/Eir-studio)）
- 本项目基于 [MIT License](./LICENSE) 开源，欢迎 **Star ⭐**、Fork 与提交 Issue / PR！
