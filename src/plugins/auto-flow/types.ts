import type { AiPromptMode } from "../ai-prompt/store";

export type AutoFlowExecutionMode = "serial" | "parallel_wave";

export type AutoFlowScopeMode = "all" | "selected" | "from_selected";

export type AutoFlowWorkerModel = "pro" | "flash" | "flash_lite";

export type AutoFlowControlSignal = "run" | "pause" | "stop";

export type AutoFlowRunStatus =
  | "ready"
  | "running"
  | "paused"
  | "completed"
  | "stopped"
  | "error";

export type AutoFlowStepStatus =
  | "pending"
  | "running"
  | "done"
  | "blocked"
  | "skipped"
  | "failed";

export type AutoFlowOptions = {
  executionMode: AutoFlowExecutionMode;
  maxConcurrency: number;
  scopeMode: AutoFlowScopeMode;
  expandSubGraphs: boolean;
  pauseOnBlocked: boolean;
  skipDoneNodes: boolean;
  includeExperiments: boolean;
  autoVerifyEachStep: boolean;
  workerModel: AutoFlowWorkerModel;
  pollIntervalSec: number;
  promptMode: "inherit" | AiPromptMode;
};

export type AutoFlowStepRecord = {
  stepKey: string;
  nodeId: string;
  label: string;
  scopePathIds: string[];
  scopeLabels: string[];
  wave: number;
  dependsOn: string[];
  isExperiment: boolean;
  status: AutoFlowStepStatus;
  conversationId?: string;
  conversationTitle?: string;
  startedAt?: string;
  finishedAt?: string;
  summary?: string;
  error?: string;
  prompt: string;
};

export type AutoFlowLogEntry = {
  time: string;
  level: "info" | "success" | "warn" | "error";
  stepKey?: string;
  message: string;
};

export type AutoFlowControlState = {
  signal: AutoFlowControlSignal;
  updatedAt: string;
  skipStepKeys: string[];
  retryStepKeys: string[];
};

export type AutoFlowStateFile = {
  schemaVersion: "1.0";
  runId: string;
  createdAt: string;
  updatedAt: string;
  mapFilePath: string;
  projectName: string;
  control: AutoFlowControlState;
  options: AutoFlowOptions;
  status: AutoFlowRunStatus;
  conductorConversationId?: string;
  activeStepKeys: string[];
  pauseReason?: string;
  steps: AutoFlowStepRecord[];
  logs: AutoFlowLogEntry[];
};

export type AutoFlowPlanResult = {
  steps: AutoFlowStepRecord[];
  pendingCount: number;
  skippedDoneCount: number;
  waveCount: number;
  cycles: string[][];
};

export type AutoFlowLiveBadge = {
  status: AutoFlowRunStatus | "idle";
  done: number;
  total: number;
};
