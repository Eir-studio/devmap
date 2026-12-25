import { useMemo, useState } from "react";
import {
  Bookmark,
  ClipboardPaste,
  FlaskConical,
  Layers,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  type DevMapClipboardPayload,
  type NodeTemplateItem,
} from "../utils/nodeClipboard";

type NodeTemplatesPopoverProps = {
  templates: NodeTemplateItem[];
  clipboardPayload: DevMapClipboardPayload | null;
  resetStatusOnInsert: boolean;
  onToggleResetStatus: (v: boolean) => void;
  onInsertTemplate: (tpl: NodeTemplateItem) => void;
  onDeleteTemplate: (id: string) => void;
  onPasteClipboard: () => void;
  onClose: () => void;
  placement?: "top" | "bottom";
};

export function NodeTemplatesPopover({
  templates,
  clipboardPayload,
  resetStatusOnInsert,
  onToggleResetStatus,
  onInsertTemplate,
  onDeleteTemplate,
  onPasteClipboard,
  onClose,
  placement = "bottom",
}: NodeTemplatesPopoverProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.sourceProjectName ?? "").toLowerCase().includes(q)
    );
  }, [templates, query]);

  const placementClass =
    placement === "top"
      ? "bottom-full left-1/2 mb-2.5 -translate-x-1/2"
      : "right-0 mt-2";

  return (
    <div
      className={`absolute z-30 w-[340px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-[#23293B] dark:bg-[#141926]/95 ${placementClass}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5 dark:border-[#23293B]">
        <div className="flex items-center gap-2">
          <Bookmark className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            常用节点库
          </span>
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400">
            {templates.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Clipboard quick paste strip */}
      {clipboardPayload && clipboardPayload.nodes.length > 0 && (
        <div className="mx-3 mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-indigo-500/30 bg-indigo-50 px-3 py-2 dark:border-indigo-400/30 dark:bg-indigo-500/15">
          <div className="min-w-0">
            <div className="truncate text-[11px] font-medium text-indigo-700 dark:text-indigo-200">
              剪贴板中有 {clipboardPayload.nodes.length} 个节点
            </div>
            {clipboardPayload.sourceProjectName && (
              <div className="truncate text-[10px] text-indigo-600/75 dark:text-indigo-300/75">
                来自：{clipboardPayload.sourceProjectName}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              onPasteClipboard();
              onClose();
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-indigo-400"
          >
            <ClipboardPaste className="h-3 w-3" />
            粘贴 (Ctrl+V)
          </button>
        </div>
      )}

      {/* Reset status option */}
      <label className="mx-3 mt-2.5 flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-[#0D1018] dark:text-slate-300">
        <input
          type="checkbox"
          checked={resetStatusOnInsert}
          onChange={(e) => onToggleResetStatus(e.target.checked)}
          className="h-3.5 w-3.5 cursor-pointer accent-indigo-500"
        />
        <span>插入常用节点时重置进度为「未开始」</span>
      </label>

      {/* Search box */}
      {templates.length > 3 && (
        <div className="mx-3 mt-2 relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索常用节点或来源项目..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-8 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-indigo-500 dark:border-[#2A3248] dark:bg-[#0B0D12] dark:text-slate-200 dark:placeholder-slate-500"
          />
        </div>
      )}

      {/* Template list */}
      <div className="mt-2 max-h-[300px] space-y-1.5 overflow-y-auto px-3 pb-3">
        {templates.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3.5 py-5 text-center dark:border-[#23293B] dark:bg-[#0D1018]/60">
            <Bookmark className="mx-auto mb-2 h-5 w-5 text-slate-400" />
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              还没有收藏的常用节点
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
              选中任意节点（支持多选和模块组）后，可直接按{" "}
              <kbd className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-white/10 dark:text-slate-300">
                Ctrl+C
              </kbd>{" "}
              /{" "}
              <kbd className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-white/10 dark:text-slate-300">
                Ctrl+V
              </kbd>{" "}
              跨项目复制粘贴，或点击右侧详情中的「收藏到常用库」永久保存。
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            未找到匹配的常用节点
          </div>
        ) : (
          filtered.map((tpl) => (
            <div
              key={tpl.id}
              onClick={() => onInsertTemplate(tpl)}
              className="group flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 transition hover:border-indigo-400/60 hover:bg-indigo-50/70 dark:border-[#202638] dark:bg-[#0D1018] dark:hover:border-indigo-500/45 dark:hover:bg-indigo-500/10"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-100">
                    {tpl.name}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-500">
                  <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-medium text-slate-600 dark:bg-white/10 dark:text-slate-300">
                    {tpl.nodeCount} 个节点
                  </span>
                  {tpl.isGroup && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-violet-500/15 px-1.5 py-0.5 font-medium text-violet-600 dark:text-violet-300">
                      <Layers className="h-2.5 w-2.5" />
                      模块组
                    </span>
                  )}
                  {tpl.isExperiment && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-600 dark:text-amber-300">
                      <FlaskConical className="h-2.5 w-2.5" />
                      实验
                    </span>
                  )}
                  {tpl.sourceProjectName && (
                    <span className="truncate max-w-[120px]">
                      来自 {tpl.sourceProjectName}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-indigo-500/10 text-indigo-600 transition group-hover:bg-indigo-500 group-hover:text-white dark:bg-indigo-500/20 dark:text-indigo-300">
                  <Plus className="h-3.5 w-3.5" />
                </span>
                <button
                  type="button"
                  title="从常用库删除"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteTemplate(tpl.id);
                  }}
                  className="rounded-md p-1 text-slate-400 opacity-0 transition hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100 dark:text-slate-500 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
