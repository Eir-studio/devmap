import { useEffect, useRef, useState } from "react";
import {
  BookmarkPlus,
  Copy,
  FlaskConical,
  Hash,
  MoreHorizontal,
  Trash2,
  Ungroup,
} from "lucide-react";
import type { ModuleFlowNode } from "../../types/devmap";

type InspectorHeaderMenuProps = {
  node: ModuleFlowNode;
  onBranchExperiment: (sourceId: string) => void;
  onUngroupSubsystem?: (id: string) => void;
  onCopyNodeToClipboard?: (node: ModuleFlowNode) => void;
  onSaveNodeAsTemplate?: (node: ModuleFlowNode) => void;
  onDeleteNode: (id: string) => void;
  onCopyId: () => void;
};

export function InspectorHeaderMenu({
  node,
  onBranchExperiment,
  onUngroupSubsystem,
  onCopyNodeToClipboard,
  onSaveNodeAsTemplate,
  onDeleteNode,
  onCopyId,
}: InspectorHeaderMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [node.id]);

  useEffect(() => {
    if (!open) return;

    const onMouseDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };

    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const hasTopSection =
    !node.data.isExperiment ||
    Boolean(node.data.subGraph && onUngroupSubsystem);

  const runAndClose = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        title="更多操作"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`rounded-lg p-1.5 transition ${
          open
            ? "bg-slate-100 text-slate-800 dark:bg-white/10 dark:text-white"
            : "text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
        }`}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-40 mt-1.5 w-52 overflow-hidden rounded-xl border border-slate-200/90 bg-white/98 p-1 shadow-[0_12px_32px_rgba(15,23,42,0.14)] backdrop-blur-xl dark:border-[#262E44] dark:bg-[#141926]/98 dark:shadow-[0_16px_38px_rgba(0,0,0,0.55)]"
        >
          {!node.data.isExperiment && (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAndClose(() => onBranchExperiment(node.id))}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/8"
            >
              <FlaskConical className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span>创建实验分支</span>
            </button>
          )}

          {node.data.subGraph && onUngroupSubsystem && (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAndClose(() => onUngroupSubsystem(node.id))}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/8"
            >
              <Ungroup className="h-3.5 w-3.5 shrink-0 text-indigo-500 dark:text-indigo-400" />
              <span>拆解还原为普通节点</span>
            </button>
          )}

          {hasTopSection && (
            <div className="my-1 border-t border-slate-100 dark:border-[#202638]" />
          )}

          {onCopyNodeToClipboard && (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAndClose(() => onCopyNodeToClipboard(node))}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/8"
            >
              <Copy className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>复制节点 (Ctrl+C)</span>
            </button>
          )}

          {onSaveNodeAsTemplate && (
            <button
              type="button"
              role="menuitem"
              onClick={() => runAndClose(() => onSaveNodeAsTemplate(node))}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/8"
            >
              <BookmarkPlus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>收藏到常用库</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => runAndClose(onCopyId)}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/8"
          >
            <span className="flex items-center gap-2">
              <Hash className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>复制节点 ID</span>
            </span>
            <span className="max-w-[72px] truncate font-mono text-[10px] text-slate-400 dark:text-slate-500">
              {node.id}
            </span>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-[#202638]" />

          <button
            type="button"
            role="menuitem"
            onClick={() => runAndClose(() => onDeleteNode(node.id))}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/12"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>删除此模块</span>
          </button>
        </div>
      )}
    </div>
  );
}
