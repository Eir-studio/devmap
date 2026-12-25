import { Pause, Play, Workflow } from "lucide-react";
import { openAutoFlowDrawer } from "./store";
import type { AutoFlowStateFile } from "./types";

type AutoFlowMiniBarProps = {
  runState: AutoFlowStateFile;
  isWriting: boolean;
  onSendControl: (signal: "run" | "pause" | "stop") => Promise<void>;
};

export function AutoFlowMiniBar({
  runState,
  isWriting,
  onSendControl,
}: AutoFlowMiniBarProps) {
  const total = runState.steps.length;
  const done = runState.steps.filter(
    (s) => s.status === "done" || s.status === "skipped"
  ).length;
  const activeStep = runState.steps.find((s) => s.status === "running");

  const statusText =
    runState.status === "running"
      ? activeStep
        ? `正在运行：${activeStep.label}`
        : "总控运行中"
      : runState.status === "paused"
        ? runState.pauseReason
          ? `已暂停：${runState.pauseReason}`
          : "已暂停"
        : "待粘贴总控指令启动";

  return (
    <div className="pointer-events-auto absolute bottom-[72px] left-1/2 z-20 flex max-w-[90vw] -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-slate-200/90 bg-white/92 px-3.5 py-2 shadow-xl backdrop-blur-xl dark:border-[#2A3248] dark:bg-[#141926]/92">
      <div className="flex items-center gap-2">
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${
            runState.status === "running"
              ? "animate-pulse bg-sky-500"
              : runState.status === "paused"
                ? "bg-amber-500"
                : "bg-indigo-500"
          }`}
        />
        <span className="max-w-[260px] truncate text-xs font-medium text-slate-700 dark:text-slate-200">
          {statusText}
        </span>
      </div>

      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
        {done}/{total}
      </span>

      {runState.status === "running" ? (
        <button
          type="button"
          disabled={isWriting}
          onClick={() => void onSendControl("pause")}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-700 transition hover:bg-amber-500/25 dark:text-amber-300"
        >
          <Pause className="h-3 w-3" />
          暂停
        </button>
      ) : runState.status === "paused" ? (
        <button
          type="button"
          disabled={isWriting}
          onClick={() => void onSendControl("run")}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-700 transition hover:bg-emerald-500/25 dark:text-emerald-300"
        >
          <Play className="h-3 w-3" />
          继续
        </button>
      ) : null}

      <button
        type="button"
        onClick={() => openAutoFlowDrawer()}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-indigo-400"
      >
        <Workflow className="h-3 w-3" />
        控制台
      </button>
    </div>
  );
}
