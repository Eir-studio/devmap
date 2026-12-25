import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Copy,
  Eye,
  FlaskConical,
  FolderSearch,
  Layers,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Square,
  Terminal,
  Workflow,
  X,
} from "lucide-react";
import { useAiPromptPrefs } from "../ai-prompt/store";
import type { DevMapPluginHost } from "../types";
import {
  buildConductorResumePrompt,
  buildConductorStartPrompt,
} from "./conductorPrompt";
import { buildAutoFlowPlan, findNodeByScopePath } from "./planner";
import { enrichAutoFlowStepsWithSlices } from "./contextSlicer";
import {
  closeAutoFlowDrawer,
  setAutoFlowDrawerTab,
  useAutoFlowOptions,
  useAutoFlowUiState,
} from "./store";
import type {
  AutoFlowOptions,
  AutoFlowPlanResult,
  AutoFlowRunStatus,
  AutoFlowScopeMode,
  AutoFlowStateFile,
  AutoFlowStepRecord,
  AutoFlowStepStatus,
  AutoFlowWorkerModel,
} from "./types";

type AutoFlowDrawerProps = {
  host: DevMapPluginHost;
  stateFilePath: string | null;
  runState: AutoFlowStateFile | null;
  lastSyncedAt: string | null;
  isWriting: boolean;
  onRefresh: () => Promise<void>;
  onStartNewFlow: (
    plan: AutoFlowPlanResult,
    options: AutoFlowOptions
  ) => Promise<AutoFlowStateFile | null>;
  onCopyStartPrompt: () => Promise<void>;
  onCopyResumePrompt: () => Promise<void>;
  onSendControl: (signal: "run" | "pause" | "stop") => Promise<void>;
  onSkipStep: (stepKey: string) => Promise<void>;
  onRetryStep: (stepKey: string) => Promise<void>;
  onStopAndResetView: () => Promise<void>;
  onRevealStateFile: () => Promise<void>;
};

const RUN_STATUS_META: Record<
  AutoFlowRunStatus,
  { label: string; badgeClass: string }
> = {
  ready: {
    label: "待启动",
    badgeClass:
      "bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  },
  running: {
    label: "运行中",
    badgeClass:
      "bg-sky-500/15 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
  },
  paused: {
    label: "已暂停",
    badgeClass:
      "bg-amber-500/20 text-amber-700 dark:bg-amber-500/25 dark:text-amber-200",
  },
  completed: {
    label: "已完成",
    badgeClass:
      "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  },
  stopped: {
    label: "已终止",
    badgeClass:
      "bg-slate-500/15 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300",
  },
  error: {
    label: "异常",
    badgeClass:
      "bg-rose-500/15 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  },
};

const STEP_STATUS_META: Record<
  AutoFlowStepStatus,
  { label: string; badgeClass: string }
> = {
  pending: {
    label: "待运行",
    badgeClass:
      "bg-slate-500/10 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300",
  },
  running: {
    label: "新对话运行中",
    badgeClass:
      "bg-sky-500/15 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
  },
  done: {
    label: "已完成",
    badgeClass:
      "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  },
  blocked: {
    label: "已卡住",
    badgeClass:
      "bg-rose-500/15 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  },
  skipped: {
    label: "已跳过",
    badgeClass:
      "bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  },
  failed: {
    label: "失败",
    badgeClass:
      "bg-rose-500/15 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  },
};

function formatTimeShort(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString("zh-CN", { hour12: false });
  } catch {
    return iso;
  }
}

export function AutoFlowDrawer({
  host,
  stateFilePath,
  runState,
  lastSyncedAt,
  isWriting,
  onRefresh,
  onStartNewFlow,
  onCopyStartPrompt,
  onCopyResumePrompt,
  onSendControl,
  onSkipStep,
  onRetryStep,
  onStopAndResetView,
  onRevealStateFile,
}: AutoFlowDrawerProps) {
  const [options, updateOptions] = useAutoFlowOptions();
  const [aiPromptPrefs] = useAiPromptPrefs();
  const { activeTab } = useAutoFlowUiState();

  const [viewMode, setViewMode] = useState<"run" | "plan">(
    runState ? "run" : "plan"
  );
  const [configOpen, setConfigOpen] = useState(
    !(runState && runState.status === "running")
  );
  const [expandedStepKey, setExpandedStepKey] = useState<string | null>(null);
  const [slicedPreviewMap, setSlicedPreviewMap] = useState<
    Record<string, string>
  >({});
  const [conductorPreviewOpen, setConductorPreviewOpen] = useState(false);
  const [copiedConvId, setCopiedConvId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeAutoFlowDrawer();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (runState && (runState.status === "running" || runState.status === "paused")) {
      setViewMode("run");
      if (runState.status === "running") {
        setConfigOpen(false);
      }
    } else if (!runState) {
      setViewMode("plan");
    }
  }, [runState?.runId, runState?.status]);

  const baseScopePathIds = useMemo(
    () => host.scopePathIds ?? [],
    [host.scopePathIds]
  );

  const plan = useMemo(
    () =>
      buildAutoFlowPlan({
        filePath: host.filePath,
        projectName: host.projectName,
        projectAiConfig: host.projectAiConfig,
        nodes: host.nodes,
        edges: host.edges,
        selectedNodes: host.selectedNodes,
        baseScopePathIds,
        baseScopeLabels: host.scopeLabels,
        options,
        aiPromptPrefs,
      }),
    [
      host.filePath,
      host.projectName,
      host.projectAiConfig,
      host.nodes,
      host.edges,
      host.selectedNodes,
      baseScopePathIds,
      host.scopeLabels,
      options,
      aiPromptPrefs,
    ]
  );

  const showingRun = Boolean(runState && viewMode === "run");
  const displayedSteps: AutoFlowStepRecord[] = showingRun
    ? runState!.steps
    : plan.steps;

  useEffect(() => {
    if (!expandedStepKey || showingRun) return;
    const step = plan.steps.find((s) => s.stepKey === expandedStepKey);
    if (!step) return;
    let cancelled = false;
    void enrichAutoFlowStepsWithSlices([step], host.filePath).then(
      ([enriched]) => {
        if (cancelled || !enriched) return;
        setSlicedPreviewMap((prev) =>
          prev[expandedStepKey] === enriched.prompt
            ? prev
            : { ...prev, [expandedStepKey]: enriched.prompt }
        );
      }
    );
    return () => {
      cancelled = true;
    };
  }, [expandedStepKey, showingRun, plan.steps, host.filePath]);

  const waveGroups = useMemo(() => {
    const map = new Map<number, AutoFlowStepRecord[]>();
    for (const step of displayedSteps) {
      const list = map.get(step.wave) ?? [];
      list.push(step);
      map.set(step.wave, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [displayedSteps]);

  const runStats = useMemo(() => {
    const list = runState?.steps ?? [];
    const total = list.length;
    const done = list.filter(
      (s) => s.status === "done" || s.status === "skipped"
    ).length;
    const running = list.filter((s) => s.status === "running").length;
    const blocked = list.filter(
      (s) => s.status === "blocked" || s.status === "failed"
    ).length;
    const pending = list.filter((s) => s.status === "pending").length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, running, blocked, pending, pct };
  }, [runState]);

  const conductorPromptPreview = useMemo(() => {
    if (!conductorPreviewOpen || !runState || !stateFilePath) return "";
    if (runState.status === "paused" || runState.status === "running") {
      return buildConductorResumePrompt(stateFilePath, runState);
    }
    return buildConductorStartPrompt(stateFilePath, runState);
  }, [conductorPreviewOpen, runState, stateFilePath]);

  const handleCopyConvId = async (convId: string) => {
    await navigator.clipboard.writeText(`conversation://${convId}`);
    setCopiedConvId(convId);
    host.showToast("已复制对话链接 conversation://...");
    setTimeout(() => setCopiedConvId(null), 1500);
  };

  const statusMeta = runState ? RUN_STATUS_META[runState.status] : null;
  const isRunActive =
    runState?.status === "ready" ||
    runState?.status === "running" ||
    runState?.status === "paused";

  return (
    <aside className="absolute top-20 right-4 bottom-4 z-30 flex w-[430px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-[#23293B] dark:bg-[#121621]/95">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#23293B]">
        <div className="flex min-w-0 items-center gap-2">
          <Workflow className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" />
          <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
            全自动流程化开发
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
            <FlaskConical className="h-2.5 w-2.5" />
            实验
          </span>
          {statusMeta && (
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            title="从磁盘重新同步运行状态"
            onClick={() => void onRefresh()}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="收起控制台 (Esc)"
            onClick={closeAutoFlowDrawer}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 bg-slate-50/70 px-3 py-1.5 dark:border-[#23293B] dark:bg-[#0D1018]">
        <button
          type="button"
          onClick={() => setAutoFlowDrawerTab("queue")}
          className={`flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
            activeTab === "queue"
              ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200 dark:bg-[#171C2B] dark:text-indigo-200 dark:ring-[#2A3248]"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          执行队列（{displayedSteps.length}）
        </button>
        <button
          type="button"
          onClick={() => setAutoFlowDrawerTab("logs")}
          className={`flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
            activeTab === "logs"
              ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200 dark:bg-[#171C2B] dark:text-indigo-200 dark:ring-[#2A3248]"
              : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          运行日志 & 指令
          {runState?.logs.length ? `（${runState.logs.length}）` : ""}
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {!host.filePath && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
            <span>尚未保存蓝图文件，无法同步状态队列。</span>
            <button
              type="button"
              onClick={() => void host.ensureSavedForAi()}
              className="shrink-0 rounded-md bg-amber-500 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-amber-400"
            >
              保存蓝图
            </button>
          </div>
        )}

        {activeTab === "queue" ? (
          <>
            {/* Live Run Banner & Toggle */}
            {runState && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-[#23293B] dark:bg-[#0D1018]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    <span>
                      进度 {runStats.done}/{runStats.total}（{runStats.pct}%）
                    </span>
                    {runStats.running > 0 && (
                      <span className="text-[10px] font-medium text-sky-600 dark:text-sky-300">
                        · {runStats.running} 对话运行中
                      </span>
                    )}
                    {runStats.blocked > 0 && (
                      <span className="text-[10px] font-medium text-rose-600 dark:text-rose-300">
                        · {runStats.blocked} 卡住
                      </span>
                    )}
                  </div>
                  <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5 text-[10px] dark:border-[#23293B] dark:bg-[#141926]">
                    <button
                      type="button"
                      onClick={() => setViewMode("run")}
                      className={`rounded px-1.5 py-0.5 font-medium transition ${
                        viewMode === "run"
                          ? "bg-indigo-500 text-white"
                          : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      }`}
                    >
                      当前运行
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("plan")}
                      className={`rounded px-1.5 py-0.5 font-medium transition ${
                        viewMode === "plan"
                          ? "bg-indigo-500 text-white"
                          : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      }`}
                    >
                      重新规划
                    </button>
                  </div>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      runState.status === "paused" || runStats.blocked > 0
                        ? "bg-amber-500"
                        : runState.status === "completed"
                          ? "bg-emerald-500"
                          : "bg-sky-500"
                    }`}
                    style={{ width: `${runStats.pct}%` }}
                  />
                </div>

                {runState.pauseReason && (
                  <div className="flex items-start gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] leading-relaxed text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>暂停原因：{runState.pauseReason}</span>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Config */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 dark:border-[#23293B] dark:bg-[#0D1018]">
              <button
                type="button"
                onClick={() => setConfigOpen((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100/70 dark:text-slate-200 dark:hover:bg-white/5"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-indigo-500" />
                  编排策略与范围配置
                </span>
                {configOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                )}
              </button>

              {configOpen && (
                <div className="space-y-2.5 border-t border-slate-200 px-3 py-2.5 text-[11px] dark:border-[#23293B]">
                  {/* Scope */}
                  <div>
                    <div className="mb-1 text-[10px] text-slate-500 dark:text-slate-400">
                      执行范围
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: "all", label: "当前视图全部" },
                          {
                            id: "selected",
                            label: `仅选中 (${host.selectedNodes.length})`,
                          },
                          { id: "from_selected", label: "从选中向下游" },
                        ] as { id: AutoFlowScopeMode; label: string }[]
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => updateOptions({ scopeMode: item.id })}
                          className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition ${
                            options.scopeMode === item.id
                              ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200"
                              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-[#23293B] dark:bg-[#141926] dark:text-slate-400"
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Execution mode + concurrency */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="mb-1 text-[10px] text-slate-500 dark:text-slate-400">
                        并发策略
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateOptions({ executionMode: "serial" })
                          }
                          className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition ${
                            options.executionMode === "serial"
                              ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200"
                              : "border-slate-200 bg-white text-slate-600 dark:border-[#23293B] dark:bg-[#141926] dark:text-slate-400"
                          }`}
                        >
                          串行 · 稳
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateOptions({ executionMode: "parallel_wave" })
                          }
                          className={`rounded-lg border px-1.5 py-1 text-[10px] font-medium transition ${
                            options.executionMode === "parallel_wave"
                              ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200"
                              : "border-slate-200 bg-white text-slate-600 dark:border-[#23293B] dark:bg-[#141926] dark:text-slate-400"
                          }`}
                        >
                          按层并发
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 text-[10px] text-slate-500 dark:text-slate-400">
                        {options.executionMode === "parallel_wave"
                          ? "最大并发数 / 新对话模型"
                          : "新对话模型"}
                      </div>
                      <div className="flex gap-1">
                        {options.executionMode === "parallel_wave" && (
                          <select
                            value={options.maxConcurrency}
                            onChange={(e) =>
                              updateOptions({
                                maxConcurrency: Number(e.target.value),
                              })
                            }
                            className="w-12 rounded-lg border border-slate-200 bg-white px-1 py-1 text-[10px] text-slate-700 outline-none dark:border-[#23293B] dark:bg-[#141926] dark:text-slate-200"
                          >
                            <option value={2}>2</option>
                            <option value={3}>3</option>
                          </select>
                        )}
                        <select
                          value={options.workerModel}
                          onChange={(e) =>
                            updateOptions({
                              workerModel: e.target.value as AutoFlowWorkerModel,
                            })
                          }
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[10px] text-slate-700 outline-none dark:border-[#23293B] dark:bg-[#141926] dark:text-slate-200"
                        >
                          <option value="pro">pro（稳健推荐）</option>
                          <option value="flash">flash（快速）</option>
                          <option value="flash_lite">flash_lite（极速）</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Background watcher interval */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      后台完成监听间隔（零 Token 触发唤醒）
                    </span>
                    <div className="flex gap-1">
                      {[3, 5, 10].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => updateOptions({ pollIntervalSec: sec })}
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition ${
                            options.pollIntervalSec === sec
                              ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200"
                              : "border-slate-200 bg-white text-slate-500 dark:border-[#23293B] dark:bg-[#141926] dark:text-slate-400"
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Checkboxes */}
                  <div className="grid grid-cols-1 gap-1.5 pt-0.5">
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={options.expandSubGraphs}
                        onChange={(e) =>
                          updateOptions({ expandSubGraphs: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-indigo-500"
                      />
                      <span>自动展开模块组/子系统（subGraph）逐个执行</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={options.pauseOnBlocked}
                        onChange={(e) =>
                          updateOptions({ pauseOnBlocked: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-indigo-500"
                      />
                      <span>遇到节点卡住（blocked）或验证失败自动暂停</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={options.skipDoneNodes}
                        onChange={(e) =>
                          updateOptions({ skipDoneNodes: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-indigo-500"
                      />
                      <span>跳过已完成（done）节点</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={options.includeExperiments}
                        onChange={(e) =>
                          updateOptions({
                            includeExperiments: e.target.checked,
                          })
                        }
                        className="h-3.5 w-3.5 accent-indigo-500"
                      />
                      <span>包含实验分支节点</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={options.autoVerifyEachStep}
                        onChange={(e) =>
                          updateOptions({
                            autoVerifyEachStep: e.target.checked,
                          })
                        }
                        className="h-3.5 w-3.5 accent-indigo-500"
                      />
                      <span>每步完成后要求跑项目验证命令</span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Cycle warning */}
            {!showingRun && plan.cycles.length > 0 && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-700 dark:text-rose-200">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  检测到循环依赖，请先断开闭环连线
                </div>
                <div className="mt-1 text-[10px] leading-relaxed opacity-90">
                  {plan.cycles.map((c) => c.join(" → ")).join("；")}
                </div>
              </div>
            )}

            {/* Empty state */}
            {displayedSteps.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-[11px] text-slate-500 dark:border-[#2A3248] dark:text-slate-400">
                {options.scopeMode === "all"
                  ? "当前视图暂无可规划节点（可尝试勾选「包含实验分支」或取消「跳过已完成」）。"
                  : "请先在画布中选中至少一个起始节点，再切换到此范围。"}
              </div>
            ) : (
              <div className="space-y-3">
                {waveGroups.map(([waveIdx, steps]) => (
                  <div key={waveIdx} className="space-y-1.5">
                    <div className="flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                      <span>Wave {waveIdx + 1}</span>
                      <span>{steps.length} 个节点</span>
                    </div>

                    {steps.map((step) => {
                      const liveNode = findNodeByScopePath(
                        host.nodes,
                        baseScopePathIds,
                        step.scopePathIds,
                        step.nodeId
                      );
                      const effectiveStatus: AutoFlowStepStatus =
                        showingRun &&
                        step.status !== "skipped" &&
                        step.status !== "running" &&
                        liveNode?.data.status === "done"
                          ? "done"
                          : step.status;
                      const sm = STEP_STATUS_META[effectiveStatus];
                      const isExpanded = expandedStepKey === step.stepKey;
                      const relativeScope = step.scopeLabels.slice(
                        host.scopeLabels.length
                      );

                      return (
                        <div
                          key={step.stepKey}
                          className={`rounded-xl border p-2.5 transition ${
                            effectiveStatus === "running"
                              ? "border-sky-500/50 bg-sky-500/5 dark:bg-sky-500/10"
                              : effectiveStatus === "blocked" ||
                                  effectiveStatus === "failed"
                                ? "border-rose-500/45 bg-rose-500/5 dark:bg-rose-500/10"
                                : "border-slate-200 bg-white dark:border-[#23293B] dark:bg-[#151A27]"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-start gap-2">
                              <div className="mt-0.5 shrink-0">
                                {effectiveStatus === "running" ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />
                                ) : effectiveStatus === "done" ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                                ) : effectiveStatus === "blocked" ||
                                  effectiveStatus === "failed" ? (
                                  <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
                                ) : (
                                  <Circle className="h-3.5 w-3.5 text-slate-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                {relativeScope.length > 0 && (
                                  <div className="truncate text-[9px] text-violet-600 dark:text-violet-300">
                                    {relativeScope.join(" > ")}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  title="在画布上定位此节点"
                                  onClick={() =>
                                    host.selectNodeById?.(step.nodeId)
                                  }
                                  className="truncate text-left text-xs font-medium text-slate-800 transition hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-300"
                                >
                                  {step.label}
                                </button>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[9px] text-slate-400">
                                  <span className="font-mono">{step.nodeId}</span>
                                  {step.isExperiment && (
                                    <span className="rounded bg-amber-500/15 px-1 text-amber-600 dark:text-amber-300">
                                      实验
                                    </span>
                                  )}
                                  {step.conversationId && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyConvId(
                                          step.conversationId!
                                        )
                                      }
                                      className="inline-flex items-center gap-0.5 rounded bg-indigo-500/10 px-1 py-0.2 font-mono text-indigo-600 hover:bg-indigo-500/20 dark:text-indigo-300"
                                    >
                                      {copiedConvId === step.conversationId ? (
                                        <Check className="h-2.5 w-2.5" />
                                      ) : (
                                        <Copy className="h-2.5 w-2.5" />
                                      )}
                                      对话 {step.conversationId.slice(0, 6)}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[9px] font-medium ${sm.badgeClass}`}
                              >
                                {sm.label}
                              </span>
                            </div>
                          </div>

                          {step.error && (
                            <div className="mt-1.5 rounded-lg bg-rose-500/10 px-2 py-1 text-[10px] leading-snug text-rose-700 dark:text-rose-200">
                              {step.error}
                            </div>
                          )}

                          {/* Quick actions */}
                          <div className="mt-1.5 flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedStepKey(isExpanded ? null : step.stepKey)
                              }
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200"
                            >
                              <Eye className="h-3 w-3" />
                              {isExpanded ? "收起" : "预览提示词"}
                            </button>

                            {showingRun &&
                              (effectiveStatus === "pending" ||
                                effectiveStatus === "blocked" ||
                                effectiveStatus === "failed") && (
                                <button
                                  type="button"
                                  disabled={isWriting}
                                  onClick={() => void onSkipStep(step.stepKey)}
                                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-amber-600 transition hover:bg-amber-500/15 dark:text-amber-300"
                                >
                                  <SkipForward className="h-3 w-3" />
                                  跳过
                                </button>
                              )}

                            {showingRun &&
                              (effectiveStatus === "blocked" ||
                                effectiveStatus === "failed" ||
                                effectiveStatus === "skipped") && (
                                <button
                                  type="button"
                                  disabled={isWriting}
                                  onClick={() => void onRetryStep(step.stepKey)}
                                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-indigo-600 transition hover:bg-indigo-500/15 dark:text-indigo-300"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  重试
                                </button>
                              )}
                          </div>

                          {isExpanded && (
                            <pre className="mt-1.5 max-h-44 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900 p-2 font-mono text-[10px] leading-relaxed text-slate-200">
                              {showingRun
                                ? step.prompt
                                : (slicedPreviewMap[step.stepKey] ?? step.prompt)}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          /* Logs & Conductor Prompt Tab */
          <div className="space-y-3">
            {stateFilePath && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 dark:border-[#23293B] dark:bg-[#0D1018]">
                <div className="min-w-0">
                  <div className="text-[10px] text-slate-400">
                    双向同步状态文件
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-700 dark:text-slate-200">
                    {stateFilePath}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void onRevealStateFile()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:text-indigo-600 dark:border-[#2A3248] dark:bg-[#141926] dark:text-slate-300"
                >
                  <FolderSearch className="h-3 w-3" />
                  定位
                </button>
              </div>
            )}

            {runState && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 dark:border-[#23293B] dark:bg-[#0D1018]">
                <button
                  type="button"
                  onClick={() => setConductorPreviewOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Terminal className="h-3.5 w-3.5 text-indigo-500" />
                    预览 Antigravity 总控指令
                  </span>
                  {conductorPreviewOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </button>
                {conductorPreviewOpen && (
                  <div className="border-t border-slate-200 p-2.5 dark:border-[#23293B]">
                    <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
                      <span>粘贴到任意 Antigravity 对话启动/续跑</span>
                      <span>{conductorPromptPreview.length} 字</span>
                    </div>
                    <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900 p-2 font-mono text-[10px] leading-relaxed text-slate-200">
                      {conductorPromptPreview}
                    </pre>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1 text-[10px] text-slate-400">
                <span>运行日志</span>
                {lastSyncedAt && (
                  <span>最近同步：{formatTimeShort(lastSyncedAt)}</span>
                )}
              </div>

              {!runState || runState.logs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-[11px] text-slate-500 dark:border-[#2A3248] dark:text-slate-400">
                  暂无运行日志，启动一次全自动流程后将在此实时记录。
                </div>
              ) : (
                <div className="space-y-1.5">
                  {[...runState.logs].reverse().map((log, idx) => (
                    <div
                      key={`${log.time}-${idx}`}
                      className="flex items-start gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-[10px] dark:border-[#202638] dark:bg-[#141926]"
                    >
                      <span
                        className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                          log.level === "success"
                            ? "bg-emerald-500"
                            : log.level === "warn"
                              ? "bg-amber-500"
                              : log.level === "error"
                                ? "bg-rose-500"
                                : "bg-sky-500"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="leading-relaxed text-slate-700 dark:text-slate-200">
                          {log.message}
                        </div>
                        <div className="mt-0.5 font-mono text-[9px] text-slate-400">
                          {formatTimeShort(log.time)}
                          {log.stepKey ? ` · ${log.stepKey}` : ""}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="border-t border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-[#23293B] dark:bg-[#0F131D]">
        {!showingRun || !isRunActive ? (
          <button
            type="button"
            disabled={
              isWriting || plan.pendingCount === 0 || plan.cycles.length > 0
            }
            onClick={() => {
              void onStartNewFlow(plan, options).then((created) => {
                if (created) setViewMode("run");
              });
            }}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isWriting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            写入队列并复制总控指令（{plan.pendingCount} 个新对话）
          </button>
        ) : runState?.status === "ready" ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onCopyStartPrompt()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-400"
            >
              <Copy className="h-3.5 w-3.5" />
              复制总控启动指令
            </button>
            <button
              type="button"
              onClick={() => void onStopAndResetView()}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-[#2A3248] dark:bg-[#141926] dark:text-slate-300 dark:hover:bg-white/5"
            >
              重新规划
            </button>
          </div>
        ) : runState?.status === "running" ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isWriting}
              onClick={() => void onSendControl("pause")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-medium text-white transition hover:bg-amber-400"
            >
              <Pause className="h-3.5 w-3.5" />
              暂停流程
            </button>
            <button
              type="button"
              disabled={isWriting}
              onClick={() => void onSendControl("stop")}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-500/25 dark:text-rose-300"
            >
              <Square className="h-3 w-3" />
              终止
            </button>
            <button
              type="button"
              title="复制总控续跑指令"
              onClick={() => void onCopyResumePrompt()}
              className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 transition hover:bg-slate-100 dark:border-[#2A3248] dark:bg-[#141926] dark:text-slate-300"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isWriting}
              onClick={() => void onSendControl("run")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-emerald-500"
            >
              <Play className="h-3.5 w-3.5" />
              继续流程并复制续跑指令
            </button>
            <button
              type="button"
              disabled={isWriting}
              onClick={() => void onSendControl("stop")}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-500/25 dark:text-rose-300"
            >
              <Square className="h-3 w-3" />
              终止
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
