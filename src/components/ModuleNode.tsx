import { useState, useRef, useEffect } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Trash2,
  FlaskConical,
  Sparkles,
  CheckSquare,
  Archive,
  Paperclip,
  Layers,
  FolderInput,
  Ungroup,
} from "lucide-react";
import {
  STATUS_META,
  summarizeSubGraph,
  type ModuleFlowNode,
} from "../types/devmap";

export function ModuleNode({ id, data, selected }: NodeProps<ModuleFlowNode>) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(data.label);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(data.label);
  }, [data.label]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commitRename = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== data.label) {
      data.onRename?.(id, trimmed);
    } else {
      setDraft(data.label);
    }
    setEditing(false);
  };

  const statusInfo = STATUS_META[data.status ?? "todo"];
  const totalTasks = data.checklist?.length ?? 0;
  const doneTasks = data.checklist?.filter((c) => c.done).length ?? 0;
  const linkedCount = data.linkedFiles?.length ?? 0;
  const isExperiment = Boolean(data.isExperiment);
  const isArchived = Boolean(data.archived);
  const isNextStep = Boolean(data.isNextStep);
  const isSubsystem = Boolean(data.subGraph);
  const subSummary = isSubsystem ? summarizeSubGraph(data.subGraph) : null;

  const containerStyle = isArchived
    ? "border-dashed border-slate-300 bg-slate-100/80 opacity-65 dark:border-slate-700/70 dark:bg-[#10131C]/75"
    : isSubsystem
      ? selected
        ? "border-violet-500 bg-gradient-to-br from-violet-50 to-indigo-50/90 shadow-[0_0_0_2px_rgba(139,92,246,0.3),0_14px_30px_rgba(15,23,42,0.14)] dark:border-violet-400 dark:from-[#1B1730] dark:to-[#151A2E] dark:shadow-[0_0_0_2px_rgba(139,92,246,0.35),0_14px_32px_rgba(0,0,0,0.5)]"
        : "border-violet-400/85 bg-gradient-to-br from-violet-50/85 to-white shadow-[0_10px_24px_rgba(109,40,217,0.1)] hover:border-violet-500 dark:border-violet-500/65 dark:from-[#19162B] dark:to-[#131826] dark:shadow-[0_10px_24px_rgba(0,0,0,0.42)] dark:hover:border-violet-400"
      : isExperiment
      ? selected
        ? "border-dashed border-amber-500 bg-amber-50 shadow-[0_0_0_2px_rgba(245,158,11,0.25),0_10px_24px_rgba(15,23,42,0.12)] dark:border-amber-400 dark:bg-[#1C1914] dark:shadow-[0_0_0_2px_rgba(245,158,11,0.28),0_12px_28px_rgba(0,0,0,0.45)]"
        : "border-dashed border-amber-400/80 bg-amber-50/70 shadow-md hover:border-amber-500 dark:border-amber-500/55 dark:bg-[#181612] dark:shadow-[0_8px_20px_rgba(0,0,0,0.35)] dark:hover:border-amber-400/80"
      : selected
        ? "border-indigo-500 bg-white shadow-[0_0_0_2px_rgba(99,102,241,0.25),0_12px_28px_rgba(15,23,42,0.12)] dark:bg-[#171D2D] dark:shadow-[0_0_0_2px_rgba(99,102,241,0.3),0_12px_28px_rgba(0,0,0,0.45)]"
        : isNextStep
          ? "border-indigo-500/85 bg-white shadow-[0_0_22px_rgba(99,102,241,0.22),0_8px_20px_rgba(15,23,42,0.08)] dark:border-indigo-400/85 dark:bg-[#151B2B] dark:shadow-[0_0_24px_rgba(99,102,241,0.28),0_8px_20px_rgba(0,0,0,0.4)]"
          : `border-slate-200 bg-white shadow-[0_6px_18px_rgba(15,23,42,0.06)] hover:border-slate-300 dark:${statusInfo.borderClass} dark:bg-[#131824] dark:shadow-[0_8px_20px_rgba(0,0,0,0.35)] dark:hover:border-[#3D4B6E]`;

  return (
    <div
      className={`group relative ${
        isSubsystem ? "min-w-[260px] max-w-[320px]" : "min-w-[230px] max-w-[290px]"
      } rounded-xl border-2 px-4 py-3 transition-all duration-150 ${containerStyle}`}
    >
      {/* Simulink-style stacked card backing for merged subsystem nodes */}
      {isSubsystem && !isArchived && (
        <>
          <div className="pointer-events-none absolute -right-1.5 -bottom-1.5 -z-10 h-full w-full rounded-xl border border-violet-400/45 bg-violet-100/70 dark:border-violet-500/35 dark:bg-[#1A1630]/80" />
          <div className="pointer-events-none absolute -right-3 -bottom-3 -z-20 h-full w-full rounded-xl border border-violet-300/35 bg-violet-50/60 dark:border-violet-500/20 dark:bg-[#141126]/65" />
        </>
      )}
      {isNextStep && !isExperiment && !isArchived && (
        <div className="pointer-events-none absolute -top-3 left-3 flex items-center gap-1 rounded-full bg-indigo-500 px-2 py-0.5 text-[10px] font-semibold text-white shadow-md">
          <Sparkles className="h-2.5 w-2.5" />
          推荐下一步
        </div>
      )}

      {/* Left target handle: hollow ring = input */}
      <Handle
        type="target"
        position={Position.Left}
        className={`!h-3 !w-3 !border-2 !bg-white dark:!bg-[#0B0D12] transition-transform hover:scale-125 ${
          isExperiment
            ? "!border-amber-400"
            : "!border-indigo-500 dark:!border-indigo-400"
        }`}
      />

      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            title="点击快速切换状态"
            onClick={(e) => {
              e.stopPropagation();
              data.onCycleStatus?.(id);
            }}
            className={`nodrag inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium transition hover:brightness-95 dark:hover:brightness-125 ${statusInfo.badgeClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dotClass}`} />
            {statusInfo.label}
          </button>

          {isSubsystem && (
            <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-500/25 dark:text-violet-200">
              <Layers className="h-2.5 w-2.5" />
              模块组 · {subSummary?.total ?? 0}
            </span>
          )}

          {isExperiment && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
              <FlaskConical className="h-2.5 w-2.5" />
              实验分支
            </span>
          )}

          {isArchived && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-700/50 dark:text-slate-400">
              <Archive className="h-2.5 w-2.5" />
              已归档
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
          {isSubsystem && (
            <button
              type="button"
              title="拆解还原模块组"
              onClick={(e) => {
                e.stopPropagation();
                data.onUngroupSubsystem?.(id);
              }}
              className="nodrag rounded-md p-1 text-slate-400 transition hover:bg-violet-500/15 hover:text-violet-600 dark:hover:text-violet-300"
            >
              <Ungroup className="h-3.5 w-3.5" />
            </button>
          )}
          {!isArchived && (
            <button
              type="button"
              title="从这里拉出实验分支"
              onClick={(e) => {
                e.stopPropagation();
                data.onBranchExperiment?.(id);
              }}
              className="nodrag rounded-md p-1 text-slate-400 transition hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-300"
            >
              <FlaskConical className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            title="删除节点"
            onClick={(e) => {
              e.stopPropagation();
              data.onDelete?.(id);
            }}
            className="nodrag rounded-md p-1 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-500 dark:text-slate-500 dark:hover:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {editing ? (
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitRename();
            if (e.key === "Escape") {
              setDraft(data.label);
              setEditing(false);
            }
          }}
          className="nodrag w-full rounded-md border border-indigo-500/70 bg-slate-50 px-2 py-1 text-sm font-semibold text-slate-900 outline-none dark:bg-[#0D1018] dark:text-slate-100"
        />
      ) : (
        <div
          onDoubleClick={() => setEditing(true)}
          title="双击编辑名称，单击打开右侧详情"
          className={`cursor-text text-sm font-semibold leading-snug ${
            data.status === "done"
              ? "text-slate-400 line-through decoration-emerald-500/60 dark:text-slate-300"
              : "text-slate-800 dark:text-slate-100"
          }`}
        >
          {data.label}
        </div>
      )}

      {data.description && (
        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {data.description}
        </p>
      )}

      {isSubsystem && subSummary && (
        <div className="mt-2.5 space-y-2 rounded-lg border border-violet-500/20 bg-violet-500/[0.06] p-2 dark:border-violet-400/20 dark:bg-violet-500/10">
          <div className="flex items-center gap-2">
            <Layers className="h-3 w-3 shrink-0 text-violet-500 dark:text-violet-300" />
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-violet-200/80 dark:bg-violet-950">
              <div
                className="h-full rounded-full bg-violet-500 transition-all duration-300 dark:bg-violet-400"
                style={{
                  width: `${
                    subSummary.total > 0
                      ? (subSummary.done / subSummary.total) * 100
                      : 0
                  }%`,
                }}
              />
            </div>
            <span className="text-[10px] font-medium text-violet-700 dark:text-violet-200">
              {subSummary.done}/{subSummary.total}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data.onEnterSubsystem?.(id);
            }}
            className="nodrag flex w-full items-center justify-center gap-1.5 rounded-md bg-violet-600/90 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-violet-500"
          >
            <FolderInput className="h-3 w-3" />
            进入子系统内部
          </button>
        </div>
      )}

      {totalTasks > 0 && (
        <div className="mt-2.5 flex items-center gap-2">
          <CheckSquare className="h-3 w-3 shrink-0 text-slate-400" />
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300 dark:bg-emerald-400"
              style={{ width: `${(doneTasks / totalTasks) * 100}%` }}
            />
          </div>
          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
            {doneTasks}/{totalTasks}
          </span>
        </div>
      )}

      {linkedCount > 0 && (
        <div className="mt-2 flex items-center gap-1 text-[10px] font-medium text-indigo-600 dark:text-indigo-300/90">
          <Paperclip className="h-2.5 w-2.5 shrink-0" />
          <span>已关联 {linkedCount} 个代码/文件</span>
        </div>
      )}

      <Handle
        type="source"
        position={Position.Right}
        className={`!h-3 !w-3 !border-2 !border-white dark:!border-[#0B0D12] transition-transform hover:scale-125 ${
          isExperiment ? "!bg-amber-400" : "!bg-indigo-500 dark:!bg-indigo-400"
        }`}
      />
    </div>
  );
}
