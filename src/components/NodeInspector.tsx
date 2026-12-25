import { useState, type ReactNode } from "react";
import {
  X,
  Plus,
  Trash2,
  FlaskConical,
  ArrowUpCircle,
  Archive,
  ArchiveRestore,
  Copy,
  Check,
  Paperclip,
  FolderPlus,
  FilePlus,
  ExternalLink,
  FolderSearch,
  Layers,
  FolderInput,
  Ungroup,
  BookmarkPlus,
} from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import {
  STATUS_META,
  STATUS_ORDER,
  type ChecklistItem,
  type ModuleFlowNode,
  type NodeStatus,
} from "../types/devmap";
import type { NodeNoteImage } from "../plugins/note-images/types";

type NodeInspectorProps = {
  node: ModuleFlowNode;
  onClose: () => void;
  onUpdateNode: (
    id: string,
    patch: Partial<{
      label: string;
      description: string;
      status: NodeStatus;
      checklist: ChecklistItem[];
      linkedFiles: string[];
      noteImages: NodeNoteImage[];
      isExperiment: boolean;
      archived: boolean;
    }>
  ) => void;
  onBranchExperiment: (sourceId: string) => void;
  onPromoteExperiment: (id: string) => void;
  onEnterSubsystem?: (id: string) => void;
  onUngroupSubsystem?: (id: string) => void;
  onCopyNodeToClipboard?: (node: ModuleFlowNode) => void;
  onSaveNodeAsTemplate?: (node: ModuleFlowNode) => void;
  onCopyNodeForAi?: (node: ModuleFlowNode) => void;
  renderNotesSlot?: () => ReactNode;
  renderFooterSlot?: (trailingAction: ReactNode) => ReactNode;
  onDeleteNode: (id: string) => void;
};

export function NodeInspector({
  node,
  onClose,
  onUpdateNode,
  onBranchExperiment,
  onPromoteExperiment,
  onEnterSubsystem,
  onUngroupSubsystem,
  onCopyNodeToClipboard,
  onSaveNodeAsTemplate,
  onCopyNodeForAi,
  renderNotesSlot,
  renderFooterSlot,
  onDeleteNode,
}: NodeInspectorProps) {
  const [newItemText, setNewItemText] = useState("");
  const [copied, setCopied] = useState(false);

  const handleAddChecklistItem = () => {
    const text = newItemText.trim();
    if (!text) return;
    const item: ChecklistItem = {
      id: `chk-${Date.now()}`,
      text,
      done: false,
    };
    onUpdateNode(node.id, {
      checklist: [...(node.data.checklist ?? []), item],
    });
    setNewItemText("");
  };

  const handleToggleChecklist = (itemId: string) => {
    onUpdateNode(node.id, {
      checklist: node.data.checklist.map((c) =>
        c.id === itemId ? { ...c, done: !c.done } : c
      ),
    });
  };

  const handleDeleteChecklist = (itemId: string) => {
    onUpdateNode(node.id, {
      checklist: node.data.checklist.filter((c) => c.id !== itemId),
    });
  };

  const handleCopy = () => {
    onCopyNodeForAi?.(node);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const deleteButton = (
    <button
      type="button"
      title="删除此节点"
      onClick={() => onDeleteNode(node.id)}
      className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-rose-500 transition hover:bg-rose-500/20 dark:text-rose-400"
    >
      <Trash2 className="h-4 w-4" />
    </button>
  );

  const linkedFiles = node.data.linkedFiles ?? [];

  const handleLinkFiles = async (directory: boolean) => {
    const picked = await open({
      title: directory ? "选择要关联的项目文件夹" : "选择要关联的代码或文档文件",
      directory,
      multiple: !directory,
    });
    if (!picked) return;
    const incoming = Array.isArray(picked) ? picked : [picked];
    const merged = Array.from(new Set([...linkedFiles, ...incoming]));
    onUpdateNode(node.id, { linkedFiles: merged });
  };

  const handleRemoveLinkedFile = (targetPath: string) => {
    onUpdateNode(node.id, {
      linkedFiles: linkedFiles.filter((p) => p !== targetPath),
    });
  };

  const handleOpenPath = async (targetPath: string) => {
    try {
      await invoke("open_local_path", { path: targetPath });
    } catch (err) {
      console.error("打开文件失败:", err);
    }
  };

  const handleRevealPath = async (targetPath: string) => {
    try {
      await invoke("reveal_in_explorer", { path: targetPath });
    } catch (err) {
      console.error("定位文件失败:", err);
    }
  };

  const getBaseName = (fullPath: string) => {
    const parts = fullPath.split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || fullPath;
  };

  return (
    <aside className="absolute top-[68px] right-4 bottom-4 z-20 flex w-[340px] flex-col overflow-hidden rounded-2xl border border-slate-200/85 bg-white/92 shadow-[0_12px_36px_rgba(15,23,42,0.1)] backdrop-blur-xl dark:border-[#23293B] dark:bg-[#121621]/92 dark:shadow-[0_16px_42px_rgba(0,0,0,0.5)]">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-[#1E2436]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold tracking-wide text-slate-800 dark:text-slate-200">
            {node.data.subGraph
              ? "模块组 / 子系统详情"
              : node.data.isExperiment
                ? "实验分支详情"
                : "模块详情"}
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-white/5 dark:text-slate-400">
            {node.id}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 divide-y divide-slate-100 overflow-y-auto px-4 dark:divide-[#1E2436]">
        <div className="py-3.5">
          <label className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            模块名称
          </label>
          <input
            value={node.data.label}
            onChange={(e) => onUpdateNode(node.id, { label: e.target.value })}
            className="w-full rounded-lg border border-slate-200/90 bg-slate-50/70 px-3 py-2 text-sm font-medium text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-[#252D42] dark:bg-[#0D1018] dark:text-slate-100 dark:focus:border-indigo-400"
          />
        </div>

        <div className="py-3.5">
          <label className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            当前进度状态
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {STATUS_ORDER.map((st) => {
              const info = STATUS_META[st];
              const active = node.data.status === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => onUpdateNode(node.id, { status: st })}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-indigo-500/80 bg-indigo-50/80 text-indigo-700 dark:border-indigo-400/70 dark:bg-indigo-500/15 dark:text-white"
                      : "border-slate-200/80 bg-transparent text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-[#23293B] dark:text-slate-400 dark:hover:border-[#343E57] dark:hover:bg-white/[0.03] dark:hover:text-slate-200"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${info.dotClass}`} />
                  {info.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="py-3.5">
        {renderNotesSlot ? (
          renderNotesSlot()
        ) : (
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              目标说明 / 思路备注
            </label>
            <textarea
              rows={3}
              placeholder="写下这个模块要解决什么问题、关键想法或验收标准..."
              value={node.data.description}
              onChange={(e) =>
                onUpdateNode(node.id, { description: e.target.value })
              }
              className="w-full resize-none rounded-lg border border-slate-200/90 bg-slate-50/70 px-3 py-2 text-xs leading-relaxed text-slate-800 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-[#252D42] dark:bg-[#0D1018] dark:text-slate-200 dark:placeholder-slate-500 dark:focus:border-indigo-400"
            />
          </div>
        )}
        </div>

        <div className="py-3.5">
          <label className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            待办小清单
          </label>
          <div className="space-y-1.5">
            {node.data.checklist.map((item) => (
              <div
                key={item.id}
                className="group flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-[#202638] dark:bg-[#0D1018]"
              >
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() => handleToggleChecklist(item.id)}
                  className="h-3.5 w-3.5 cursor-pointer accent-emerald-500"
                />
                <span
                  className={`flex-1 text-xs ${
                    item.done
                      ? "text-slate-400 line-through dark:text-slate-500"
                      : "text-slate-700 dark:text-slate-200"
                  }`}
                >
                  {item.text}
                </span>
                <button
                  type="button"
                  onClick={() => handleDeleteChecklist(item.id)}
                  className="text-slate-400 opacity-0 transition hover:text-rose-500 group-hover:opacity-100 dark:text-slate-600 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>

          <div className="mt-2 flex gap-1.5">
            <input
              value={newItemText}
              onChange={(e) => setNewItemText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddChecklistItem();
              }}
              placeholder="输入子任务，按回车添加..."
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-indigo-500 dark:border-[#2A3248] dark:bg-[#0B0D12] dark:text-slate-200 dark:placeholder-slate-500"
            />
            <button
              type="button"
              onClick={handleAddChecklistItem}
              className="rounded-lg bg-slate-200 px-2.5 py-1.5 text-slate-700 transition hover:bg-indigo-500 hover:text-white dark:bg-white/10 dark:text-slate-200"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Linked code files / folders */}
        <div className="py-3.5">
          <div className="mb-1.5 flex items-center justify-between">
            <label className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <Paperclip className="h-3 w-3" />
              关联代码 / 文件夹
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleLinkFiles(false)}
                className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-200"
              >
                <FilePlus className="h-2.5 w-2.5" />
                文件
              </button>
              <button
                type="button"
                onClick={() => handleLinkFiles(true)}
                className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-indigo-500/20 dark:hover:text-indigo-200"
              >
                <FolderPlus className="h-2.5 w-2.5" />
                文件夹
              </button>
            </div>
          </div>

          {linkedFiles.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2.5 text-[11px] text-slate-400 dark:border-[#23293B] dark:bg-[#0D1018]/60 dark:text-slate-500">
              关联真实代码文件后，点击即可直接打开，且「发给 AI 开发」会自动带上精准路径。
            </div>
          ) : (
            <div className="space-y-1.5">
              {linkedFiles.map((filePath) => (
                <div
                  key={filePath}
                  className="group flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-[#202638] dark:bg-[#0D1018]"
                >
                  <button
                    type="button"
                    title={`点击打开：${filePath}`}
                    onClick={() => handleOpenPath(filePath)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300">
                      {getBaseName(filePath)}
                    </div>
                    <div className="truncate text-[10px] text-slate-400 dark:text-slate-500">
                      {filePath}
                    </div>
                  </button>
                  <button
                    type="button"
                    title="直接打开"
                    onClick={() => handleOpenPath(filePath)}
                    className="rounded p-1 text-slate-400 transition hover:bg-indigo-500/15 hover:text-indigo-500"
                  >
                    <ExternalLink className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="在文件夹中定位"
                    onClick={() => handleRevealPath(filePath)}
                    className="rounded p-1 text-slate-400 transition hover:bg-indigo-500/15 hover:text-indigo-500"
                  >
                    <FolderSearch className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="取消关联"
                    onClick={() => handleRemoveLinkedFile(filePath)}
                    className="rounded p-1 text-slate-400 opacity-0 transition hover:text-rose-500 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Subsystem / Merged Module Group Control */}
        {node.data.subGraph && (
          <div className="py-3.5">
            <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 dark:border-[#23293B] dark:bg-[#0D1018]/70">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Layers className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                  子系统内部模块 ({node.data.subGraph.nodes.length})
                </div>
                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                  嵌套封装
                </span>
              </div>

              <div className="mb-3 max-h-32 space-y-1 overflow-y-auto pr-1">
                {node.data.subGraph.nodes.slice(0, 8).map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center gap-2 rounded-md bg-white px-2 py-1 text-[11px] text-slate-700 dark:bg-[#131722] dark:text-slate-200"
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        STATUS_META[sub.data.status ?? "todo"].dotClass
                      }`}
                    />
                    <span className="truncate">{sub.data.label}</span>
                  </div>
                ))}
                {node.data.subGraph.nodes.length > 8 && (
                  <div className="px-2 text-[10px] text-slate-400">
                    还有 {node.data.subGraph.nodes.length - 8} 个子模块...
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => onEnterSubsystem?.(node.id)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-400"
                >
                  <FolderInput className="h-3.5 w-3.5" />
                  进入子系统内部编辑
                </button>
                <button
                  type="button"
                  onClick={() => onUngroupSubsystem?.(node.id)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-[#2A3248] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/10"
                >
                  <Ungroup className="h-3.5 w-3.5" />
                  拆解还原到当前画布
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="py-3.5">
          <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 dark:border-[#23293B] dark:bg-[#0D1018]/70">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <FlaskConical className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
              灵感试错沙盘
            </div>
            {node.data.isExperiment ? (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => onPromoteExperiment(node.id)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                >
                  <ArrowUpCircle className="h-3.5 w-3.5" />
                  试成了！一键转正为主线
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNode(node.id, { archived: !node.data.archived })
                  }
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-[#2A3248] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/10"
                >
                  {node.data.archived ? (
                    <>
                      <ArchiveRestore className="h-3.5 w-3.5" />
                      恢复显示该实验分支
                    </>
                  ) : (
                    <>
                      <Archive className="h-3.5 w-3.5" />
                      试废了，折叠归档（保留记录）
                    </>
                  )}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onBranchExperiment(node.id)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-amber-400/60 hover:text-amber-700 dark:border-[#2A3248] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:border-amber-500/50 dark:hover:text-amber-300"
              >
                <FlaskConical className="h-3.5 w-3.5 text-amber-500" />
                从这里拉出一条虚线实验分支
              </button>
            )}
          </div>
        </div>

        {/* Cross-project Reuse Actions */}
        <div className="py-3.5">
          <div className="mb-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            跨项目复用
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onCopyNodeToClipboard?.(node)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:border-indigo-400/50 hover:text-indigo-600 dark:border-[#252D42] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:border-indigo-400/50 dark:hover:text-indigo-300"
            >
              <Copy className="h-3 w-3" />
              复制 (Ctrl+C)
            </button>
            <button
              type="button"
              onClick={() => onSaveNodeAsTemplate?.(node)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:border-indigo-400/50 hover:text-indigo-600 dark:border-[#252D42] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:border-indigo-400/50 dark:hover:text-indigo-300"
            >
              <BookmarkPlus className="h-3 w-3" />
              收藏常用库
            </button>
          </div>
        </div>
      </div>

      {renderFooterSlot ? (
        renderFooterSlot(deleteButton)
      ) : (
        <div className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 dark:border-[#23293B] dark:bg-[#0F131D]">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-400"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                已复制，去粘贴给 AI 吧
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                复制本模块给 AI 开发
              </>
            )}
          </button>

          {deleteButton}
        </div>
      )}
    </aside>
  );
}
