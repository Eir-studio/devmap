import { FlaskConical, Workflow } from "lucide-react";
import type { DevMapPlugin, DevMapPluginHost } from "../types";
import { AutoFlowDrawer } from "./AutoFlowDrawer";
import { AutoFlowMiniBar } from "./AutoFlowMiniBar";
import {
  openAutoFlowDrawer,
  toggleAutoFlowDrawer,
  useAutoFlowUiState,
} from "./store";
import { useAutoFlowSession } from "./useAutoFlowSession";

/**
 * 实验隔离开关：设为 false 即可一键下线本实验插件，不影响主线功能。
 */
export const AUTO_FLOW_EXPERIMENT_ENABLED = true;

function AutoFlowToolbarButton({ host }: { host: DevMapPluginHost }) {
  const { drawerOpen, liveBadge } = useAutoFlowUiState();
  const isRunning = liveBadge.status === "running";
  const isPaused = liveBadge.status === "paused";
  const isReady = liveBadge.status === "ready";

  return (
    <button
      type="button"
      title="实验功能：全自动流程化开发（为每个节点新建 Antigravity 独立对话并双向同步进度）"
      onClick={() => {
        host.onOpenPluginMenu();
        toggleAutoFlowDrawer();
      }}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
        drawerOpen
          ? "border-amber-500 bg-amber-500/20 text-amber-800 dark:border-amber-400 dark:bg-amber-500/25 dark:text-amber-200"
          : isRunning
            ? "border-sky-500/45 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-400/40 dark:bg-sky-500/15 dark:text-sky-200"
            : isPaused
              ? "border-amber-500/45 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200"
              : "border-amber-500/35 bg-amber-50/80 text-amber-700 hover:bg-amber-100 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
      }`}
    >
      {isRunning ? (
        <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" />
      ) : (
        <Workflow className="h-3.5 w-3.5" />
      )}
      <span>
        {isRunning
          ? `运行中 ${liveBadge.done}/${liveBadge.total}`
          : isPaused
            ? `已暂停 ${liveBadge.done}/${liveBadge.total}`
            : isReady
              ? `待启动 ${liveBadge.done}/${liveBadge.total}`
              : "自动流程"}
      </span>
      {!isRunning && !isPaused && !isReady && (
        <FlaskConical className="h-3 w-3 opacity-75" />
      )}
    </button>
  );
}

function AutoFlowMultiSelectButton({ host }: { host: DevMapPluginHost }) {
  const count = host.selectedNodes.length;
  return (
    <button
      type="button"
      title="将选中的节点编排为全自动流程队列（每个节点新建独立对话）"
      onClick={() => openAutoFlowDrawer("selected")}
      className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-700 transition hover:bg-amber-500/25 dark:bg-amber-500/20 dark:text-amber-300 dark:hover:bg-amber-500/30"
    >
      <Workflow className="h-3 w-3" />
      自动流程 ({count})
    </button>
  );
}

function AutoFlowOverlay({ host }: { host: DevMapPluginHost }) {
  const { drawerOpen } = useAutoFlowUiState();
  const session = useAutoFlowSession(host, drawerOpen);

  if (drawerOpen) {
    return (
      <AutoFlowDrawer
        host={host}
        stateFilePath={session.stateFilePath}
        runState={session.runState}
        lastSyncedAt={session.lastSyncedAt}
        isWriting={session.isWriting}
        onRefresh={session.refreshFromDisk}
        onStartNewFlow={session.startNewFlow}
        onCopyStartPrompt={session.copyStartPrompt}
        onCopyResumePrompt={session.copyResumePrompt}
        onSendControl={session.sendControl}
        onSkipStep={session.skipStep}
        onRetryStep={session.retryStep}
        onStopAndResetView={session.stopAndResetView}
        onRevealStateFile={session.revealStateFile}
      />
    );
  }

  if (
    session.runState &&
    (session.runState.status === "ready" ||
      session.runState.status === "running" ||
      session.runState.status === "paused")
  ) {
    return (
      <AutoFlowMiniBar
        runState={session.runState}
        isWriting={session.isWriting}
        onSendControl={session.sendControl}
      />
    );
  }

  return null;
}

export const autoFlowPlugin: DevMapPlugin = {
  id: "auto-flow-exp",
  name: "全自动流程化开发（实验）",
  description:
    "将蓝图拓扑编排为可暂停/恢复/跳过的执行队列，联动 Antigravity 总控为每个节点自动新建独立对话并双向同步实时进度。",
  version: "0.1.0-exp",
  renderToolbarSlot: (host) => <AutoFlowToolbarButton host={host} />,
  renderMultiSelectSlot: (host) => <AutoFlowMultiSelectButton host={host} />,
  renderCanvasOverlaySlot: (host) => <AutoFlowOverlay host={host} />,
};
