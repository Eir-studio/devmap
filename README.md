<div align="center">

<img src="./docs/images/hero-banner.jpg" alt="DevMap — Visual Project Navigator & AI Sandbox" width="100%" />

<br />

# DevMap — 可视化开发导航仪

**超轻量、纯本地、高颜值的 Windows 项目全景导航仪与灵感试错沙盘**  
基于 **Tauri v2 + React + Rust** 构建 · 天然适配 **Antigravity（反重力）、ChatGPT、DSH** 等 AI 开发工具

<p>
  <a href="https://github.com/Eir-studio/devmap/releases/latest">
    <img src="https://img.shields.io/badge/Release-v1.1.0-6366F1?style=for-the-badge" alt="Release v1.1.0" />
  </a>
  <img src="https://img.shields.io/badge/Platform-Windows%20x64-0EA5E9?style=for-the-badge" alt="Windows x64" />
  <img src="https://img.shields.io/badge/Built%20With-Tauri%20v2%20%2B%20Rust-F59E0B?style=for-the-badge" alt="Tauri v2 + Rust" />
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-10B981?style=for-the-badge" alt="MIT License" />
  </a>
</p>

<p>
  <a href="https://github.com/Eir-studio/devmap/releases/latest"><strong>⬇️ 下载 Windows 安装包（仅 ~2.1 MB）</strong></a>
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
| **🗺️ 可视化模块全景画布** | 无限画布自由拖拽、缩放与小地图导航；内置**一键自动整齐排版**（分层拓扑防重叠）与 **40 步撤销/重做（`Ctrl+Z` / `Ctrl+Y`）**。 |
| **✨ 进度状态与「推荐下一步」** | 支持 `未开始 / 进行中 / 已完成 / 卡住了` 4 种状态与待办小清单，自动高亮所有前置已完成、当前可立即推进的下一步模块。 |
| **🧪 灵感试错沙盘（实验分支）** | 从任意节点一键拉出橙色虚线「实验分支」尝试新想法——试成了**一键转正为主线**，试废了**一键折叠归档**，绝不污染主线计划。 |
| **📎 画布 ↔ 真实代码双向打通** | 每个卡片可挂载本地代码文件或文件夹，点击直接打开或在资源管理器中定位；发给 AI 时自动带上精准代码路径。 |
| **🤖 AI 协同 + Rust 实时热监听** | 蓝图直接保存为项目目录内的标准 `devmap.json`，AI 可直接读写；Rust 后台静默监听文件变化，外部 AI 更新进度后画布**自动实时刷新**。 |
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

### 打包 Windows 正式安装程序
```bash
npm run tauri build
```
打包产物位于 `src-tauri/target/release/bundle/`（包含 `.exe` 与 `.msi` 安装程序，体积约 2~3 MB）。

---

## 👤 作者与开源协议

- 作者：**仙屿Eir**（[@Eir-studio](https://github.com/Eir-studio)）
- 本项目基于 [MIT License](./LICENSE) 开源，欢迎 **Star ⭐**、Fork 与提交 Issue / PR！
