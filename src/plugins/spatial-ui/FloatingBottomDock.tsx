import type { ReactNode } from "react";
import {
  Bookmark,
  Hand,
  LayoutGrid,
  MousePointer2,
  Plus,
  Redo2,
  Undo2,
} from "lucide-react";
import type { CanvasToolMode } from "./types";

export type FloatingBottomDockProps = {
  toolMode: CanvasToolMode;
  spacePressed: boolean;
  onChangeToolMode: (mode: CanvasToolMode) => void;
  onAddNode: () => void;
  templatesMenuOpen: boolean;
  templatesCount: number;
  onToggleTemplatesMenu: () => void;
  templatesPopover?: ReactNode;
  onAutoLayout: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
};

export function FloatingBottomDock({
  toolMode,
  spacePressed,
  onChangeToolMode,
  onAddNode,
  templatesMenuOpen,
  templatesCount,
  onToggleTemplatesMenu,
  templatesPopover,
  onAutoLayout,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: FloatingBottomDockProps) {
  const effectiveMode: CanvasToolMode = spacePressed ? "pan" : toolMode;

  return (
    <div className="pointer-events-auto absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-slate-200/80 bg-white/90 px-2 py-1.5 shadow-[0_8px_28px_rgba(15,23,42,0.1)] backdrop-blur-xl dark:border-[#23293B]/90 dark:bg-[#121621]/90 dark:shadow-[0_12px_32px_rgba(0,0,0,0.5)]">
      {/* Mode switch: Select / Pan */}
      <div className="flex items-center rounded-xl bg-slate-100/90 p-0.5 dark:bg-white/[0.06]">
        <button
          type="button"
          title="框选 / 选择模式 (V)"
          aria-pressed={effectiveMode === "select"}
          onClick={() => onChangeToolMode("select")}
          className={`rounded-lg p-1.5 transition ${
            effectiveMode === "select"
              ? "bg-white text-indigo-600 shadow-sm dark:bg-[#1E2538] dark:text-indigo-300"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <MousePointer2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="抓手平移模式 (H 或按住 Space)"
          aria-pressed={effectiveMode === "pan"}
          onClick={() => onChangeToolMode("pan")}
          className={`rounded-lg p-1.5 transition ${
            effectiveMode === "pan"
              ? "bg-white text-indigo-600 shadow-sm dark:bg-[#1E2538] dark:text-indigo-300"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <Hand className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mx-1 h-5 w-px bg-slate-200/90 dark:bg-[#23293B]" />

      {/* Core authoring actions */}
      <button
        type="button"
        onClick={onAddNode}
        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-indigo-400 active:scale-[0.98]"
      >
        <Plus className="h-3.5 w-3.5" />
        新建模块
      </button>

      <div className="relative">
        <button
          type="button"
          title="常用节点库（跨项目复用模板与剪贴板粘贴）"
          onClick={onToggleTemplatesMenu}
          className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition ${
            templatesMenuOpen
              ? "bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
          }`}
        >
          <Bookmark className="h-3.5 w-3.5" />
          常用库
          {templatesCount > 0 && (
            <span className="rounded-full bg-slate-100 px-1.5 py-0.2 font-mono text-[10px] font-medium text-slate-600 tabular-nums dark:bg-white/10 dark:text-slate-300">
              {templatesCount}
            </span>
          )}
        </button>
        {templatesMenuOpen && templatesPopover}
      </div>

      <button
        type="button"
        title="一键自动整齐排版（主线分层 + 实验分支归位）"
        onClick={onAutoLayout}
        className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
      >
        <LayoutGrid className="h-3.5 w-3.5" />
        自动排版
      </button>

      <div className="mx-1 h-5 w-px bg-slate-200/90 dark:bg-[#23293B]" />

      {/* Undo / Redo */}
      <button
        type="button"
        title="撤销 (Ctrl+Z)"
        disabled={!canUndo}
        onClick={onUndo}
        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
      >
        <Undo2 className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        title="重做 (Ctrl+Y)"
        disabled={!canRedo}
        onClick={onRedo}
        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
      >
        <Redo2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
