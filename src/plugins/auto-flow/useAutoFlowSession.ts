import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { DevMapPluginHost } from "../types";
import {
  buildConductorResumePrompt,
  buildConductorStartPrompt,
} from "./conductorPrompt";
import { enrichAutoFlowStepsWithSlices } from "./contextSlicer";
import {
  createInitialAutoFlowState,
  getAutoFlowStatePath,
  patchAutoFlowControl,
  readAutoFlowStateFile,
  writeAutoFlowStateFile,
} from "./stateProtocol";
import { setAutoFlowLiveBadge } from "./store";
import type {
  AutoFlowControlSignal,
  AutoFlowOptions,
  AutoFlowPlanResult,
  AutoFlowStateFile,
} from "./types";

function isActiveRunStatus(status?: AutoFlowStateFile["status"]): boolean {
  return status === "ready" || status === "running" || status === "paused";
}

export function useAutoFlowSession(host: DevMapPluginHost, drawerOpen: boolean) {
  const stateFilePath = useMemo(
    () => (host.filePath ? getAutoFlowStatePath(host.filePath) : null),
    [host.filePath]
  );

  const [runState, setRunState] = useState<AutoFlowStateFile | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isWriting, setIsWriting] = useState(false);

  const loadTokenRef = useRef(0);
  const stateFilePathRef = useRef(stateFilePath);
  stateFilePathRef.current = stateFilePath;

  const refreshFromDisk = useCallback(async () => {
    const path = stateFilePathRef.current;
    if (!path) {
      setRunState(null);
      setLastSyncedAt(null);
      return;
    }
    const token = ++loadTokenRef.current;
    const loaded = await readAutoFlowStateFile(path);
    if (token !== loadTokenRef.current || path !== stateFilePathRef.current) {
      return;
    }
    if (loaded) {
      setRunState(loaded);
      setLastSyncedAt(new Date().toISOString());
    } else {
      setRunState(null);
    }
  }, []);

  // Reload whenever blueprint filePath changes or canvas nodes refresh from disk
  useEffect(() => {
    void refreshFromDisk();
  }, [stateFilePath, host.nodes, refreshFromDisk]);

  // Poll every 1.5s while drawer is open or a run is active
  const shouldPoll = Boolean(
    stateFilePath && (drawerOpen || isActiveRunStatus(runState?.status))
  );
  useEffect(() => {
    if (!shouldPoll) return;
    const timer = window.setInterval(() => {
      void refreshFromDisk();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [shouldPoll, refreshFromDisk]);

  // Push live badge summary to toolbar widget
  useEffect(() => {
    if (!runState) {
      setAutoFlowLiveBadge({ status: "idle", done: 0, total: 0 });
      return;
    }
    const total = runState.steps.length;
    const done = runState.steps.filter(
      (s) => s.status === "done" || s.status === "skipped"
    ).length;
    setAutoFlowLiveBadge({ status: runState.status, done, total });
  }, [runState]);

  const startNewFlow = useCallback(
    async (plan: AutoFlowPlanResult, options: AutoFlowOptions) => {
      let mapFilePath = host.filePath;
      if (host.flushSaveForAi) {
        mapFilePath = await host.flushSaveForAi();
      } else if (!mapFilePath) {
        const saved = await host.ensureSavedForAi();
        if (!saved) return null;
        mapFilePath = host.filePath;
      }
      if (!mapFilePath) {
        host.showToast("请先保存 devmap.json 蓝图文件后再启动全自动流程");
        return null;
      }

      const targetStatePath = getAutoFlowStatePath(mapFilePath);
      const enrichedSteps = await enrichAutoFlowStepsWithSlices(
        plan.steps,
        mapFilePath
      );
      const initial = createInitialAutoFlowState({
        mapFilePath,
        projectName: host.projectName,
        options,
        steps: enrichedSteps,
      });

      setIsWriting(true);
      try {
        const wrote = await writeAutoFlowStateFile(targetStatePath, initial);
        const prompt = buildConductorStartPrompt(targetStatePath, initial);
        await navigator.clipboard.writeText(prompt);
        setRunState(initial);
        setLastSyncedAt(new Date().toISOString());

        if (wrote) {
          host.showToast(
            `已写入执行队列并复制总控指令（${plan.pendingCount} 个新对话），粘贴到 Antigravity 即可启动！`
          );
        } else {
          host.showToast(
            "已复制总控指令（当前环境无法写入本地文件，请在桌面端运行）"
          );
        }
        return initial;
      } finally {
        setIsWriting(false);
      }
    },
    [host]
  );

  const copyStartPrompt = useCallback(async () => {
    if (!runState || !stateFilePath) return;
    const prompt = buildConductorStartPrompt(stateFilePath, runState);
    await navigator.clipboard.writeText(prompt);
    host.showToast("已复制 Antigravity 总控启动指令！");
  }, [runState, stateFilePath, host]);

  const copyResumePrompt = useCallback(async () => {
    if (!runState || !stateFilePath) return;
    const prompt = buildConductorResumePrompt(stateFilePath, runState);
    await navigator.clipboard.writeText(prompt);
    host.showToast("已复制 Antigravity 总控续跑指令！");
  }, [runState, stateFilePath, host]);

  const sendControl = useCallback(
    async (signal: AutoFlowControlSignal) => {
      if (!runState || !stateFilePath) return;
      setIsWriting(true);
      try {
        const updated = await patchAutoFlowControl(
          stateFilePath,
          runState,
          (latest) => {
            const now = new Date().toISOString();
            const message =
              signal === "pause"
                ? "用户在 DevMap 点击了暂停，等待总控安全暂停。"
                : signal === "stop"
                  ? "用户在 DevMap 点击了终止流程。"
                  : "用户在 DevMap 点击了继续执行。";
            return {
              ...latest,
              control: {
                ...latest.control,
                signal,
                updatedAt: now,
              },
              ...(signal === "run" ? { pauseReason: undefined } : {}),
              logs: [
                ...latest.logs,
                {
                  time: now,
                  level: signal === "stop" ? "warn" : "info",
                  message,
                },
              ],
            };
          }
        );
        setRunState(updated);
        setLastSyncedAt(new Date().toISOString());

        if (signal === "pause") {
          host.showToast("已发出暂停信号，总控将在本轮检查时暂停");
        } else if (signal === "stop") {
          host.showToast("已发出终止信号，总控将在本轮检查时停止");
        } else {
          const resumePrompt = buildConductorResumePrompt(stateFilePath, updated);
          await navigator.clipboard.writeText(resumePrompt);
          host.showToast("已设为继续并复制续跑指令，粘贴给总控对话即可恢复！");
        }
      } finally {
        setIsWriting(false);
      }
    },
    [runState, stateFilePath, host]
  );

  const skipStep = useCallback(
    async (stepKey: string) => {
      if (!runState || !stateFilePath) return;
      setIsWriting(true);
      try {
        const updated = await patchAutoFlowControl(
          stateFilePath,
          runState,
          (latest) => {
            const now = new Date().toISOString();
            const nextSkip = latest.control.skipStepKeys.includes(stepKey)
              ? latest.control.skipStepKeys
              : [...latest.control.skipStepKeys, stepKey];
            const nextRetry = latest.control.retryStepKeys.filter(
              (k) => k !== stepKey
            );
            return {
              ...latest,
              control: {
                ...latest.control,
                skipStepKeys: nextSkip,
                retryStepKeys: nextRetry,
                updatedAt: now,
              },
              steps: latest.steps.map((s) =>
                s.stepKey === stepKey &&
                (s.status === "pending" ||
                  s.status === "blocked" ||
                  s.status === "failed")
                  ? { ...s, status: "skipped", finishedAt: now }
                  : s
              ),
              logs: [
                ...latest.logs,
                {
                  time: now,
                  level: "warn",
                  stepKey,
                  message: `已标记跳过步骤：${stepKey}`,
                },
              ],
            };
          }
        );
        setRunState(updated);
        host.showToast("已标记跳过该节点");
      } finally {
        setIsWriting(false);
      }
    },
    [runState, stateFilePath, host]
  );

  const retryStep = useCallback(
    async (stepKey: string) => {
      if (!runState || !stateFilePath) return;
      setIsWriting(true);
      try {
        const updated = await patchAutoFlowControl(
          stateFilePath,
          runState,
          (latest) => {
            const now = new Date().toISOString();
            const nextRetry = latest.control.retryStepKeys.includes(stepKey)
              ? latest.control.retryStepKeys
              : [...latest.control.retryStepKeys, stepKey];
            const nextSkip = latest.control.skipStepKeys.filter(
              (k) => k !== stepKey
            );
            return {
              ...latest,
              control: {
                ...latest.control,
                retryStepKeys: nextRetry,
                skipStepKeys: nextSkip,
                updatedAt: now,
              },
              steps: latest.steps.map((s) =>
                s.stepKey === stepKey
                  ? {
                      ...s,
                      status: "pending",
                      error: undefined,
                      conversationId: undefined,
                      startedAt: undefined,
                      finishedAt: undefined,
                    }
                  : s
              ),
              logs: [
                ...latest.logs,
                {
                  time: now,
                  level: "info",
                  stepKey,
                  message: `已加入重试队列：${stepKey}`,
                },
              ],
            };
          }
        );
        setRunState(updated);
        host.showToast("已重置该节点为待运行（重试）");
      } finally {
        setIsWriting(false);
      }
    },
    [runState, stateFilePath, host]
  );

  const stopAndResetView = useCallback(async () => {
    if (runState && stateFilePath && isActiveRunStatus(runState.status)) {
      await patchAutoFlowControl(stateFilePath, runState, (latest) => {
        const now = new Date().toISOString();
        return {
          ...latest,
          status: "stopped",
          activeStepKeys: [],
          control: {
            ...latest.control,
            signal: "stop",
            updatedAt: now,
          },
          logs: [
            ...latest.logs,
            {
              time: now,
              level: "warn",
              message: "用户已终止当前流程并切回重新规划。",
            },
          ],
        };
      });
    }
    setRunState(null);
    host.showToast("已切回队列规划视图");
  }, [runState, stateFilePath, host]);

  const revealStateFile = useCallback(async () => {
    if (!stateFilePath) return;
    try {
      await invoke("reveal_in_explorer", { path: stateFilePath });
    } catch (err) {
      host.showToast(`定位状态文件失败：${String(err)}`);
    }
  }, [stateFilePath, host]);

  return {
    stateFilePath,
    runState,
    lastSyncedAt,
    isWriting,
    refreshFromDisk,
    startNewFlow,
    copyStartPrompt,
    copyResumePrompt,
    sendControl,
    skipStep,
    retryStep,
    stopAndResetView,
    revealStateFile,
  };
}
