import type { ReactNode } from "react";
import {
  Archive,
  ArrowLeft,
  ChevronRight,
  Download,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Moon,
  PanelLeft,
  Radio,
  Save,
  Sun,
} from "lucide-react";
import type { ScopeCrumb } from "./types";

export type FloatingTopIslandsProps = {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  projectName: string;
  editingProjectName: boolean;
  onStartEditProjectName: () => void;
  onChangeProjectName: (name: string) => void;
  onFinishEditProjectName: () => void;
  doneMainCount: number;
  totalMainCount: number;
  currentFilePath: string | null;
  onRevealCurrentFile: () => void;
  scopeCrumbs: ScopeCrumb[];
  onNavigateScope: (depth: number) => void;
  isDirty: boolean;
  onOpenFile: () => void;
  onSave: (forceSaveAs?: boolean) => void;
  exportMenuOpen: boolean;
  onToggleExportMenu: () => void;
  onCloseExportMenu: () => void;
  onExportPng: () => void;
  onExportMarkdown: () => void;
  pluginToolbarSlot?: ReactNode;
  archivedCount: number;
  showArchived: boolean;
  onToggleShowArchived: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
};

const ISLAND_SURFACE =
  "rounded-xl border border-slate-200/80 bg-white/88 shadow-[0_4px_20px_rgba(15,23,42,0.07)] backdrop-blur-xl dark:border-[#23293B]/90 dark:bg-[#121621]/88 dark:shadow-[0_8px_28px_rgba(0,0,0,0.45)]";

export function FloatingTopIslands({
  sidebarOpen,
  onToggleSidebar,
  projectName,
  editingProjectName,
  onStartEditProjectName,
  onChangeProjectName,
  onFinishEditProjectName,
  doneMainCount,
  totalMainCount,
  currentFilePath,
  onRevealCurrentFile,
  scopeCrumbs,
  onNavigateScope,
  isDirty,
  onOpenFile,
  onSave,
  exportMenuOpen,
  onToggleExportMenu,
  onCloseExportMenu,
  onExportPng,
  onExportMarkdown,
  pluginToolbarSlot,
  archivedCount,
  showArchived,
  onToggleShowArchived,
  isDark,
  onToggleTheme,
}: FloatingTopIslandsProps) {
  return (
    <div className="pointer-events-none absolute top-3 right-4 left-4 z-20 flex items-start justify-between gap-3">
      {/* Top-Left Island: Project Identity + Breadcrumbs */}
      <div className="pointer-events-auto flex max-w-[46vw] flex-col items-start gap-2">
        <div
          className={`flex items-center gap-2 px-2 py-1.5 ${ISLAND_SURFACE}`}
        >
          <button
            type="button"
            title="切换最近打开的项目列表"
            onClick={onToggleSidebar}
            className={`rounded-lg p-1.5 transition ${
              sidebarOpen
                ? "bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <div className="h-4 w-px bg-slate-200/90 dark:bg-[#23293B]" />

          <div className="flex min-w-0 items-center gap-2 pr-1">
            {editingProjectName ? (
              <input
                autoFocus
                value={projectName}
                onChange={(e) => onChangeProjectName(e.target.value)}
                onBlur={onFinishEditProjectName}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onFinishEditProjectName();
                }}
                className="w-40 rounded-md border border-indigo-500/70 bg-slate-50 px-1.5 py-0.5 text-sm font-semibold text-slate-900 outline-none dark:bg-[#0B0D12] dark:text-white"
              />
            ) : (
              <h1
                onDoubleClick={onStartEditProjectName}
                title="双击修改项目名称"
                className="cursor-text truncate text-sm font-semibold tracking-tight text-slate-800 dark:text-slate-100"
              >
                {projectName}
              </h1>
            )}

            <span
              title={`主线完成进度：${doneMainCount} / ${totalMainCount}`}
              className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 tabular-nums dark:bg-white/[0.06] dark:text-slate-300"
            >
              {doneMainCount}/{totalMainCount}
            </span>

            {currentFilePath ? (
              <button
                type="button"
                onClick={onRevealCurrentFile}
                title={`热监听中：${currentFilePath}\n点击在资源管理器中定位`}
                className="inline-flex shrink-0 items-center gap-1 rounded-md px-1 py-0.5 text-sky-600 transition hover:bg-sky-500/10 dark:text-sky-400"
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500 dark:bg-sky-400" />
                <Radio className="h-3 w-3" />
              </button>
            ) : (
              <span
                title="未绑定本地文件 · 仅暂存会话，点击右上角「保存」独立落盘"
                className="inline-flex shrink-0 items-center gap-1 px-1"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
              </span>
            )}
          </div>
        </div>

        {/* Scope Breadcrumb Pill (Subsystem navigation) */}
        {scopeCrumbs.length > 0 && (
          <div
            className={`flex max-w-full flex-wrap items-center gap-1 px-2.5 py-1 text-xs ${ISLAND_SURFACE}`}
          >
            <button
              type="button"
              onClick={() => onNavigateScope(scopeCrumbs.length - 1)}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <ArrowLeft className="h-3 w-3" />
              返回
            </button>

            <div className="mx-0.5 h-3.5 w-px bg-slate-200 dark:bg-[#262E44]" />

            <button
              type="button"
              onClick={() => onNavigateScope(0)}
              className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              主蓝图
            </button>

            {scopeCrumbs.map((crumb, idx) => {
              const isLast = idx === scopeCrumbs.length - 1;
              return (
                <div key={crumb.id} className="flex items-center gap-0.5">
                  <ChevronRight className="h-3 w-3 text-slate-300 dark:text-slate-600" />
                  {isLast ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                      <Layers className="h-3 w-3" />
                      {crumb.label}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigateScope(idx + 1)}
                      className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      {crumb.label}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top-Right Island: File, AI Plugins, Archive & Theme */}
      <div
        className={`pointer-events-auto relative flex items-center gap-1 px-1.5 py-1.5 ${ISLAND_SURFACE}`}
      >
        <button
          type="button"
          onClick={onOpenFile}
          title="打开本地 devmap.json 蓝图"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          打开
        </button>

        <button
          type="button"
          title={
            isDirty
              ? "有未保存的更改（Ctrl+S 保存 · Ctrl+Shift+S 另存为）"
              : "保存蓝图（Ctrl+S 保存 · Ctrl+Shift+S 另存为）"
          }
          onClick={() => onSave(false)}
          className="relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
        >
          <Save className="h-3.5 w-3.5 shrink-0" />
          保存
          {isDirty && (
            <span
              aria-label="有未保存的更改"
              className="pointer-events-none absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-amber-500"
            />
          )}
        </button>

        <div className="relative">
          <button
            type="button"
            title="导出高清 PNG 图片或 Markdown 项目大纲"
            onClick={onToggleExportMenu}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
              exportMenuOpen
                ? "bg-slate-100 text-slate-900 dark:bg-white/10 dark:text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            导出
          </button>

          {exportMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-2xl backdrop-blur-xl dark:border-[#23293B] dark:bg-[#141926]/95">
              <button
                type="button"
                onClick={() => {
                  onCloseExportMenu();
                  onSave(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200"
              >
                <Save className="h-3.5 w-3.5 text-amber-500" />
                另存为独立蓝图 (Ctrl+Shift+S)
              </button>
              <div className="my-1 h-px bg-slate-200 dark:bg-[#23293B]" />
              <button
                type="button"
                onClick={onExportPng}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200"
              >
                <ImageIcon className="h-3.5 w-3.5 text-indigo-500" />
                导出高清 PNG 全景图
              </button>
              <button
                type="button"
                onClick={onExportMarkdown}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200"
              >
                <FileText className="h-3.5 w-3.5 text-emerald-500" />
                导出 Markdown 大纲
              </button>
            </div>
          )}
        </div>

        {pluginToolbarSlot && (
          <>
            <div className="mx-0.5 h-4 w-px bg-slate-200/90 dark:bg-[#23293B]" />
            <div className="flex items-center gap-1">{pluginToolbarSlot}</div>
          </>
        )}

        <div className="mx-0.5 h-4 w-px bg-slate-200/90 dark:bg-[#23293B]" />

        {archivedCount > 0 && (
          <button
            type="button"
            onClick={onToggleShowArchived}
            title="显示或隐藏已归档节点"
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
              showArchived
                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200"
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            <span className="tabular-nums">{archivedCount}</span>
          </button>
        )}

        <button
          type="button"
          title={isDark ? "切换为浅色主题" : "切换为深色主题"}
          onClick={onToggleTheme}
          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
        >
          {isDark ? (
            <Sun className="h-3.5 w-3.5" />
          ) : (
            <Moon className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}
