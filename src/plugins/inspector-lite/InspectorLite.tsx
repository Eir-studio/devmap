import { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowUpCircle,
  Check,
  ChevronDown,
  Copy,
  FlaskConical,
  FolderInput,
  Layers,
  Plus,
  Ungroup,
  X,
} from "lucide-react";
import {
  STATUS_META,
  STATUS_ORDER,
  summarizeSubGraph,
  type ChecklistItem,
  type ModuleFlowNode,
} from "../../types/devmap";
import type { DevMapPluginHost, InspectorPluginActions } from "../types";
import { InspectorHeaderMenu } from "./InspectorHeaderMenu";
import { InspectorLinkedFiles } from "./InspectorLinkedFiles";

type InspectorLiteProps = {
  host: DevMapPluginHost;
  node: ModuleFlowNode;
  actions: InspectorPluginActions;
};

export function InspectorLite({ host, node, actions }: InspectorLiteProps) {
  const [newItemText, setNewItemText] = useState("");
  const [copied, setCopied] = useState(false);
  const [subListOpen, setSubListOpen] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setNewItemText("");
    setSubListOpen(false);
    setCopied(false);
  }, [node.id]);

  // Auto-resize Notion-style title textarea to fit long titles without truncation
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [node.data.label, node.id]);

  const checklist = node.data.checklist ?? [];
  const totalTasks = checklist.length;
  const doneTasks = checklist.filter((c) => c.done).length;
  const progressPercent =
    totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const statusInfo = STATUS_META[node.data.status ?? "todo"];
  const subSummary = node.data.subGraph
    ? summarizeSubGraph(node.data.subGraph)
    : null;

  const handleAddChecklistItem = () => {
    const text = newItemText.trim();
    if (!text) return;
    const item: ChecklistItem = {
      id: `chk-${Date.now()}`,
      text,
      done: false,
    };
    actions.onUpdateNode(node.id, {
      checklist: [...checklist, item],
    });
    setNewItemText("");
  };

  const handleToggleChecklist = (itemId: string) => {
    actions.onUpdateNode(node.id, {
      checklist: checklist.map((c) =>
        c.id === itemId ? { ...c, done: !c.done } : c
      ),
    });
  };

  const handleDeleteChecklist = (itemId: string) => {
    actions.onUpdateNode(node.id, {
      checklist: checklist.filter((c) => c.id !== itemId),
    });
  };

  const handleCopyId = () => {
    void navigator.clipboard.writeText(node.id);
    host.showToast(`已复制节点 ID：${node.id}`);
  };

  const handleFallbackCopy = () => {
    actions.onCopyNodeForAi?.(node);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <aside className="absolute top-[68px] right-4 bottom-4 z-20 flex w-[340px] flex-col overflow-hidden rounded-2xl border border-slate-200/85 bg-white/94 shadow-[0_12px_36px_rgba(15,23,42,0.1)] backdrop-blur-xl dark:border-[#23293B] dark:bg-[#121621]/94 dark:shadow-[0_16px_42px_rgba(0,0,0,0.5)]">
      {/* Slim header: clear type badge + overflow menu + close */}
      <div className="flex items-center justify-between border-b border-slate-100/90 px-4 py-2.5 dark:border-[#1E2436]">
        <div className="flex items-center gap-2">
          {node.data.subGraph ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-300">
              <Layers className="h-3.5 w-3.5" />
              模块组
            </span>
          ) : node.data.isExperiment ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-300">
              <FlaskConical className="h-3.5 w-3.5" />
              实验分支
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span className={`h-2 w-2 rounded-full ${statusInfo.dotClass}`} />
              主线模块
            </span>
          )}

          {node.data.archived && (
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-white/8 dark:text-slate-400">
              已归档
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          <InspectorHeaderMenu
            node={node}
            onBranchExperiment={actions.onBranchExperiment}
            onUngroupSubsystem={actions.onUngroupSubsystem}
            onCopyNodeToClipboard={actions.onCopyNodeToClipboard}
            onSaveNodeAsTemplate={actions.onSaveNodeAsTemplate}
            onDeleteNode={actions.onDeleteNode}
            onCopyId={handleCopyId}
          />
          <button
            type="button"
            title="关闭详情"
            onClick={actions.onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable clean body */}
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
        {/* Section A: Title + single-row status bar (+ contextual strip when relevant) */}
        <div className="space-y-2.5">
          <textarea
            ref={titleRef}
            rows={1}
            placeholder="模块名称"
            value={node.data.label}
            onChange={(e) =>
              actions.onUpdateNode(node.id, { label: e.target.value })
            }
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            className="-mx-2 block w-[calc(100%+16px)] resize-none overflow-hidden rounded-lg border border-transparent bg-transparent px-2 py-1 text-[15px] font-semibold leading-snug text-slate-900 placeholder-slate-400 outline-none transition hover:bg-slate-100/70 focus:border-indigo-400/70 focus:bg-white dark:text-slate-100 dark:placeholder-slate-500 dark:hover:bg-white/[0.04] dark:focus:border-indigo-400/60 dark:focus:bg-[#0D1018]"
          />

          <div
            role="radiogroup"
            aria-label="模块状态"
            className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100/85 p-1 dark:bg-[#0C0F17]"
          >
            {STATUS_ORDER.map((st) => {
              const info = STATUS_META[st];
              const active = node.data.status === st;
              return (
                <button
                  key={st}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => actions.onUpdateNode(node.id, { status: st })}
                  className={`flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition ${
                    active
                      ? "bg-white text-slate-900 shadow-sm dark:bg-[#1B2233] dark:text-white"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${info.dotClass}`}
                  />
                  <span>{info.label}</span>
                </button>
              );
            })}
          </div>

          {/* Contextual experiment strip: only shown for experiment branches */}
          {node.data.isExperiment && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-50/75 px-2.5 py-2 dark:border-amber-400/20 dark:bg-amber-500/10">
              <span className="truncate text-[11px] font-medium text-amber-800 dark:text-amber-200">
                {node.data.archived ? "已归档实验" : "当前为实验分支"}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => actions.onPromoteExperiment(node.id)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1 text-[10px] font-semibold text-emerald-700 transition hover:bg-emerald-500/25 dark:bg-emerald-500/20 dark:text-emerald-300"
                >
                  <ArrowUpCircle className="h-3 w-3" />
                  转正为主线
                </button>
                <button
                  type="button"
                  onClick={() =>
                    actions.onUpdateNode(node.id, {
                      archived: !node.data.archived,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-white/80 px-2 py-1 text-[10px] font-medium text-slate-600 transition hover:bg-white hover:text-slate-900 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
                >
                  {node.data.archived ? (
                    <>
                      <ArchiveRestore className="h-3 w-3" />
                      恢复
                    </>
                  ) : (
                    <>
                      <Archive className="h-3 w-3" />
                      归档
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Contextual subsystem card: only shown for merged groups */}
          {node.data.subGraph && subSummary && (
            <div className="rounded-xl border border-indigo-500/20 bg-indigo-50/55 p-2.5 dark:border-indigo-400/20 dark:bg-indigo-500/10">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 text-[11px] font-medium text-indigo-800 dark:text-indigo-200">
                  子系统 · {node.data.subGraph.nodes.length} 个模块
                  <span className="ml-1.5 text-[10px] font-normal text-indigo-600/80 dark:text-indigo-300/80">
                    ({subSummary.done}/{subSummary.total} 已完成)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSubListOpen((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 transition hover:bg-indigo-500/10 dark:text-indigo-300"
                >
                  <span>列表</span>
                  <ChevronDown
                    className={`h-3 w-3 transition-transform duration-150 ${
                      subListOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
              </div>

              {subListOpen && (
                <div className="mt-2 max-h-32 space-y-1 overflow-y-auto pr-0.5">
                  {node.data.subGraph.nodes.map((sub) => (
                    <div
                      key={sub.id}
                      className="flex items-center gap-2 rounded-md bg-white/85 px-2 py-1 text-[11px] text-slate-700 dark:bg-[#131722]/90 dark:text-slate-200"
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          STATUS_META[sub.data.status ?? "todo"].dotClass
                        }`}
                      />
                      <span className="truncate">{sub.data.label}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => actions.onEnterSubsystem?.(node.id)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-400"
                >
                  <FolderInput className="h-3.5 w-3.5" />
                  进入内部编辑
                </button>
                {actions.onUngroupSubsystem && (
                  <button
                    type="button"
                    onClick={() => actions.onUngroupSubsystem?.(node.id)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200/80 bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-white hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
                  >
                    <Ungroup className="h-3.5 w-3.5" />
                    拆解
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Section B: Notes & images (plugin slot with minimal fallback) */}
        <div>
          {actions.renderNotesSlot ? (
            actions.renderNotesSlot()
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
                说明
              </label>
              <textarea
                rows={3}
                placeholder="写下目标、思路或验收标准..."
                value={node.data.description}
                onChange={(e) =>
                  actions.onUpdateNode(node.id, { description: e.target.value })
                }
                className="w-full resize-none rounded-lg border border-slate-200/80 bg-slate-50/60 px-3 py-2 text-xs leading-relaxed text-slate-800 placeholder-slate-400 outline-none transition focus:border-indigo-400 focus:bg-white dark:border-[#23293B] dark:bg-white/[0.03] dark:text-slate-200 dark:placeholder-slate-500 dark:focus:border-indigo-400/70"
              />
            </div>
          )}
        </div>

        {/* Section C: Checklist with compact progress bar */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              待办清单
            </span>
            {totalTasks > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                  doneTasks === totalTasks
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-slate-100 text-slate-500 dark:bg-white/8 dark:text-slate-300"
                }`}
              >
                {doneTasks} / {totalTasks}
              </span>
            )}
          </div>

          {totalTasks > 0 && (
            <div className="mb-2 h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/8">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  doneTasks === totalTasks ? "bg-emerald-500" : "bg-indigo-500"
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          )}

          {totalTasks > 0 && (
            <div className="mb-1.5 space-y-0.5">
              {checklist.map((item) => (
                <div
                  key={item.id}
                  className="group flex items-start gap-2 rounded-lg px-1.5 py-1.5 transition hover:bg-slate-100/80 dark:hover:bg-white/[0.04]"
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={() => handleToggleChecklist(item.id)}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-emerald-500"
                    />
                    <span
                      className={`flex-1 break-words text-xs leading-relaxed ${
                        item.done
                          ? "text-slate-400 line-through dark:text-slate-500"
                          : "text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      {item.text}
                    </span>
                  </label>
                  <button
                    type="button"
                    title="删除此项"
                    onClick={() => handleDeleteChecklist(item.id)}
                    className="mt-0.5 shrink-0 rounded p-0.5 text-slate-400 opacity-0 transition hover:text-rose-500 group-hover:opacity-100 focus:opacity-100 dark:text-slate-500 dark:hover:text-rose-400"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200/70 bg-slate-50/50 px-2 py-1 transition focus-within:border-indigo-400 focus-within:bg-white dark:border-[#23293B] dark:bg-white/[0.02] dark:focus-within:border-indigo-400/70 dark:focus-within:bg-[#0D1018]">
            <Plus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              value={newItemText}
              onChange={(e) => setNewItemText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddChecklistItem();
              }}
              placeholder="添加待办..."
              className="min-w-0 flex-1 bg-transparent py-0.5 text-xs text-slate-800 placeholder-slate-400 outline-none dark:text-slate-200 dark:placeholder-slate-500"
            />
            {newItemText.trim() && (
              <button
                type="button"
                onClick={handleAddChecklistItem}
                className="shrink-0 rounded-md bg-indigo-500 px-2 py-0.5 text-[10px] font-medium text-white transition hover:bg-indigo-400"
              >
                添加
              </button>
            )}
          </div>
        </div>

        {/* Section D: Collapsible compact linked files */}
        <InspectorLinkedFiles
          linkedFiles={node.data.linkedFiles ?? []}
          nodeId={node.id}
          onChangeFiles={(files) =>
            actions.onUpdateNode(node.id, { linkedFiles: files })
          }
        />
      </div>

      {/* Slim footer: NO delete button passed here (lives safely in header menu) */}
      {actions.renderFooterSlot ? (
        actions.renderFooterSlot(undefined)
      ) : (
        <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 dark:border-[#1E2436] dark:bg-[#0F131D]/80">
          <button
            type="button"
            onClick={handleFallbackCopy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-400"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                已复制，去粘贴给 AI
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                复制给 AI 开发
              </>
            )}
          </button>
        </div>
      )}
    </aside>
  );
}
