import { useState, useRef, useEffect } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Trash2,
  FlaskConical,
  Sparkles,
  CheckSquare,
  Archive,
  Paperclip,
  Image as ImageIcon,
  Layers,
  ArrowUpRight,
  Ungroup,
  Copy,
} from "lucide-react";
import {
  STATUS_META,
  summarizeSubGraph,
  type ModuleFlowNode,
} from "../types/devmap";
import {
  useSemanticZoomTier,
  useSpatialCanvas,
} from "../plugins/spatial-ui";

export function ModuleNode({ id, data, selected }: NodeProps<ModuleFlowNode>) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(data.label);
  const inputRef = useRef<HTMLInputElement>(null);

  const zoomTier = useSemanticZoomTier();
  const { pathHighlight } = useSpatialCanvas();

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
  const noteImageCount = data.noteImages?.length ?? 0;
  const isExperiment = Boolean(data.isExperiment);
  const isArchived = Boolean(data.archived);
  const isNextStep = Boolean(data.isNextStep);
  const isSubsystem = Boolean(data.subGraph);
  const subSummary = isSubsystem ? summarizeSubGraph(data.subGraph) : null;

  const isPathHighlighted =
    pathHighlight.isDimmingActive && pathHighlight.highlightedNodeIds.has(id);
  const isDimmed = pathHighlight.isDimmingActive && !isPathHighlighted;
  const isOverview = zoomTier === "overview";
  const isDetail = zoomTier === "detail";

  // Restrained, desaturated default surface — high-saturation color reserved for selection
  const containerSurface = isArchived
    ? "border border-dashed border-slate-300/80 bg-slate-100/75 opacity-60 dark:border-slate-700/70 dark:bg-[#10131C]/70"
    : selected
      ? isExperiment
        ? "border border-dashed border-amber-500 bg-white ring-2 ring-amber-500/20 shadow-[0_12px_28px_rgba(15,23,42,0.12)] dark:border-amber-400 dark:bg-[#171B26] dark:ring-amber-400/25 dark:shadow-[0_14px_32px_rgba(0,0,0,0.5)]"
        : "border border-indigo-500 bg-white ring-2 ring-indigo-500/20 shadow-[0_12px_28px_rgba(15,23,42,0.12)] dark:border-indigo-400 dark:bg-[#171C2A] dark:ring-indigo-400/25 dark:shadow-[0_14px_32px_rgba(0,0,0,0.5)]"
      : isPathHighlighted
        ? isExperiment
          ? "border border-dashed border-amber-400/80 bg-white shadow-[0_8px_22px_rgba(15,23,42,0.08)] dark:border-amber-400/65 dark:bg-[#161A25] dark:shadow-[0_10px_26px_rgba(0,0,0,0.42)]"
          : "border border-indigo-300 bg-white shadow-[0_8px_22px_rgba(15,23,42,0.08)] dark:border-indigo-500/55 dark:bg-[#151A27] dark:shadow-[0_10px_26px_rgba(0,0,0,0.42)]"
        : isExperiment
          ? "border border-dashed border-slate-300 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.04)] hover:border-slate-400 dark:border-slate-600/80 dark:bg-[#131722] dark:shadow-[0_6px_18px_rgba(0,0,0,0.32)] dark:hover:border-slate-500"
          : "border border-slate-200/90 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.04)] hover:border-slate-300 hover:shadow-[0_6px_18px_rgba(15,23,42,0.08)] dark:border-[#23293B] dark:bg-[#131722] dark:shadow-[0_6px_18px_rgba(0,0,0,0.32)] dark:hover:border-[#343E57]";

  const dimmingClass = isDimmed ? "opacity-35 hover:opacity-85" : "opacity-100";

  const handleClass = `!h-2.5 !w-2.5 !border-[1.5px] !bg-white dark:!bg-[#0B0D12] transition-all duration-150 hover:!scale-125 ${
    selected
      ? isExperiment
        ? "!border-amber-500 dark:!border-amber-400"
        : "!border-indigo-500 dark:!border-indigo-400"
      : isExperiment
        ? "!border-slate-300 group-hover:!border-amber-400 dark:!border-slate-600"
        : "!border-slate-300 group-hover:!border-indigo-500 dark:!border-slate-600 dark:group-hover:!border-indigo-400"
  }`;

  const progressRatio =
    isSubsystem && subSummary && subSummary.total > 0
      ? (subSummary.done / subSummary.total) * 100
      : totalTasks > 0
        ? (doneTasks / totalTasks) * 100
        : null;

  const hasMetaRow =
    (isSubsystem && subSummary) ||
    totalTasks > 0 ||
    linkedCount > 0 ||
    noteImageCount > 0;

  return (
    <div
      className={`group relative w-[264px] rounded-xl pl-4 pr-3.5 py-3 transition-all duration-150 ${containerSurface} ${dimmingClass}`}
    >
      {/* Neutral single-layer stacked card backing for merged subsystem nodes */}
      {isSubsystem && !isArchived && (
        <div
          className={`pointer-events-none absolute -right-1.5 -bottom-1.5 -z-10 h-full w-full rounded-xl border transition-colors ${
            selected
              ? "border-indigo-300/70 bg-slate-100/90 dark:border-indigo-500/35 dark:bg-[#191F30]"
              : "border-slate-200/80 bg-slate-50/90 dark:border-[#1E2436] dark:bg-[#10141F]"
          }`}
        />
      )}

      {/* Left 3px (4px in overview) status accent bar */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-2.5 bottom-2.5 left-1.5 rounded-full transition-colors ${
          isOverview ? "w-1" : "w-[3px]"
        } ${statusInfo.barClass}`}
      />

      {/* Restrained Next-Step indicator */}
      {isNextStep && !isExperiment && !isArchived && !isOverview && (
        <div className="pointer-events-none absolute -top-2.5 left-3.5 inline-flex items-center gap-1 rounded-full border border-indigo-200/90 bg-white px-1.5 py-0.2 text-[9px] font-semibold text-indigo-600 shadow-sm dark:border-indigo-500/40 dark:bg-[#151B2B] dark:text-indigo-300">
          <Sparkles className="h-2.5 w-2.5" />
          下一步
        </div>
      )}

      {/* Input Handle */}
      <Handle
        type="target"
        position={Position.Left}
        className={handleClass}
      />

      {/* OVERVIEW TIER: Big title + status dot only for crisp macro architecture scanning */}
      {isOverview ? (
        <div className="flex min-h-[58px] flex-col justify-center py-0.5">
          <div className="flex items-start gap-2">
            <span
              className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${statusInfo.dotClass}`}
            />
            <div
              onDoubleClick={() => setEditing(true)}
              className={`line-clamp-2 text-[17px] font-bold leading-snug tracking-tight ${
                data.status === "done"
                  ? "text-slate-400 dark:text-slate-400"
                  : "text-slate-800 dark:text-slate-100"
              }`}
            >
              {data.label}
            </div>
          </div>
          {(isSubsystem || isExperiment) && (
            <div className="mt-1.5 flex items-center gap-2 pl-[18px] text-[11px] font-medium text-slate-400 dark:text-slate-500">
              {isSubsystem && (
                <span className="inline-flex items-center gap-1">
                  <Layers className="h-3 w-3" />
                  {subSummary?.done ?? 0}/{subSummary?.total ?? 0}
                </span>
              )}
              {isExperiment && (
                <span className="inline-flex items-center gap-1">
                  <FlaskConical className="h-3 w-3" />
                  实验
                </span>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Compact Top Header: Status dot + subtle tags | Hover actions + Subsystem arrow */}
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                title={`当前：${statusInfo.label}（点击切换状态）`}
                onClick={(e) => {
                  e.stopPropagation();
                  data.onCycleStatus?.(id);
                }}
                className="nodrag inline-flex items-center gap-1.5 rounded-md py-0.5 text-[11px] font-medium text-slate-500 transition hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusInfo.dotClass}`}
                />
                <span>{statusInfo.label}</span>
              </button>

              {isSubsystem && (
                <span
                  title="合并的子系统模块组"
                  className="inline-flex items-center gap-1 rounded px-1 py-0.2 text-[10px] font-medium text-slate-400 dark:text-slate-500"
                >
                  <Layers className="h-2.5 w-2.5" />
                  {subSummary?.total ?? 0}
                </span>
              )}

              {isExperiment && (
                <span
                  title="实验分支"
                  className="inline-flex items-center gap-0.5 rounded px-1 py-0.2 text-[10px] font-medium text-amber-600/80 dark:text-amber-400/80"
                >
                  <FlaskConical className="h-2.5 w-2.5" />
                  实验
                </span>
              )}

              {isArchived && (
                <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                  <Archive className="h-2.5 w-2.5" />
                  归档
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              {/* Hover quick actions */}
              <div className="flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                {isSubsystem && (
                  <button
                    type="button"
                    title="拆解还原模块组"
                    onClick={(e) => {
                      e.stopPropagation();
                      data.onUngroupSubsystem?.(id);
                    }}
                    className="nodrag rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
                  >
                    <Ungroup className="h-3 w-3" />
                  </button>
                )}
                {!isArchived && (
                  <button
                    type="button"
                    title="复制节点（支持跨项目 Ctrl+V 粘贴）"
                    onClick={(e) => {
                      e.stopPropagation();
                      data.onCopyNode?.(id);
                    }}
                    className="nodrag rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-white/10 dark:hover:text-indigo-300"
                  >
                    <Copy className="h-3 w-3" />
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
                    className="nodrag rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-amber-600 dark:hover:bg-white/10 dark:hover:text-amber-300"
                  >
                    <FlaskConical className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  title="删除节点"
                  onClick={(e) => {
                    e.stopPropagation();
                    data.onDelete?.(id);
                  }}
                  className="nodrag rounded-md p-1 text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-500 dark:text-slate-500 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>

              {/* Minimal permanent top-right enter arrow for subsystems */}
              {isSubsystem && (
                <button
                  type="button"
                  title="进入子系统内部"
                  onClick={(e) => {
                    e.stopPropagation();
                    data.onEnterSubsystem?.(id);
                  }}
                  className="nodrag rounded-md p-1 text-slate-400 opacity-50 transition hover:bg-slate-100 hover:text-indigo-600 group-hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-indigo-300"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Title */}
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
              className="nodrag w-full rounded-md border border-indigo-500/60 bg-slate-50 px-2 py-1 text-[13px] font-semibold text-slate-900 outline-none dark:bg-[#0D1018] dark:text-slate-100"
            />
          ) : (
            <div
              onDoubleClick={() => setEditing(true)}
              title="双击编辑名称，单击打开右侧详情"
              className={`cursor-text text-[13px] font-semibold leading-snug ${
                data.status === "done"
                  ? "text-slate-400 line-through decoration-slate-300 dark:text-slate-400 dark:decoration-slate-600"
                  : "text-slate-800 dark:text-slate-100"
              }`}
            >
              {data.label}
            </div>
          )}

          {/* Description (detail tier only) */}
          {isDetail && data.description && (
            <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
              {data.description}
            </p>
          )}

          {/* Thin progress bar (detail tier only) */}
          {isDetail && progressRatio !== null && (
            <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  progressRatio >= 100
                    ? "bg-emerald-500 dark:bg-emerald-400"
                    : "bg-indigo-500/80 dark:bg-indigo-400/80"
                }`}
                style={{ width: `${progressRatio}%` }}
              />
            </div>
          )}

          {/* Unified single-row metadata footer */}
          {(hasMetaRow || (isDetail && isSubsystem)) && (
            <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] font-medium text-slate-400 tabular-nums dark:text-slate-500">
              <div className="flex flex-wrap items-center gap-2.5">
                {isSubsystem && subSummary && (
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3 w-3" />
                    {subSummary.done}/{subSummary.total}
                  </span>
                )}
                {totalTasks > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <CheckSquare className="h-3 w-3" />
                    {doneTasks}/{totalTasks}
                  </span>
                )}
                {linkedCount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Paperclip className="h-3 w-3" />
                    {linkedCount}
                  </span>
                )}
                {noteImageCount > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <ImageIcon className="h-3 w-3" />
                    {noteImageCount}
                  </span>
                )}
              </div>

              {isDetail && isSubsystem && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    data.onEnterSubsystem?.(id);
                  }}
                  className={`nodrag inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[10.5px] font-medium text-indigo-600 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15 ${
                    selected
                      ? "opacity-100"
                      : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  进入
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* Output Handle */}
      <Handle
        type="source"
        position={Position.Right}
        className={handleClass}
      />
    </div>
  );
}
