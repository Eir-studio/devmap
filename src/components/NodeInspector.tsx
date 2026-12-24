import { useState } from "react";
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
} from "lucide-react";
import {
  STATUS_META,
  STATUS_ORDER,
  type ChecklistItem,
  type ModuleFlowNode,
  type NodeStatus,
} from "../types/devmap";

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
      isExperiment: boolean;
      archived: boolean;
    }>
  ) => void;
  onBranchExperiment: (sourceId: string) => void;
  onPromoteExperiment: (id: string) => void;
  onCopyNodeForAi: (node: ModuleFlowNode) => void;
  onDeleteNode: (id: string) => void;
};

export function NodeInspector({
  node,
  onClose,
  onUpdateNode,
  onBranchExperiment,
  onPromoteExperiment,
  onCopyNodeForAi,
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
    onCopyNodeForAi(node);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <aside className="absolute top-20 right-4 bottom-4 z-20 flex w-[340px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-[#23293B] dark:bg-[#121621]/95">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#23293B]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold tracking-wide text-slate-800 dark:text-slate-200">
            {node.data.isExperiment ? "实验分支详情" : "模块详情"}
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

      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        <div>
          <label className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            模块名称
          </label>
          <input
            value={node.data.label}
            onChange={(e) => onUpdateNode(node.id, { label: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-indigo-500 dark:border-[#2A3248] dark:bg-[#0B0D12] dark:text-slate-100"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
            当前进度状态
          </label>
          <div className="grid grid-cols-2 gap-2">
            {STATUS_ORDER.map((st) => {
              const info = STATUS_META[st];
              const active = node.data.status === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => onUpdateNode(node.id, { status: st })}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    active
                      ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-white"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-[#23293B] dark:bg-[#0D1018] dark:text-slate-400 dark:hover:border-[#36415E] dark:hover:text-slate-200"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${info.dotClass}`} />
                  {info.label}
                </button>
              );
            })}
          </div>
        </div>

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
            className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-800 placeholder-slate-400 outline-none focus:border-indigo-500 dark:border-[#2A3248] dark:bg-[#0B0D12] dark:text-slate-200 dark:placeholder-slate-500"
          />
        </div>

        <div>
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

        <div className="rounded-xl border border-amber-500/30 bg-amber-50 p-3 dark:border-amber-500/25 dark:bg-amber-500/5">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
            <FlaskConical className="h-3.5 w-3.5" />
            灵感试错沙盘
          </div>
          {node.data.isExperiment ? (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => onPromoteExperiment(node.id)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-700 transition hover:bg-emerald-500/25 dark:bg-emerald-500/20 dark:text-emerald-300 dark:hover:bg-emerald-500/30"
              >
                <ArrowUpCircle className="h-3.5 w-3.5" />
                试成了！一键转正为主线
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateNode(node.id, { archived: !node.data.archived })
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-300 dark:bg-slate-700/40 dark:text-slate-300 dark:hover:bg-slate-700/70"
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
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-800 transition hover:bg-amber-500/25 dark:text-amber-200"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              从这里拉出一条虚线实验分支
            </button>
          )}
        </div>
      </div>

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

        <button
          type="button"
          title="删除此节点"
          onClick={() => onDeleteNode(node.id)}
          className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-rose-500 transition hover:bg-rose-500/20 dark:text-rose-400"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
