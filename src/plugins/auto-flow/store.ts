import { useCallback, useSyncExternalStore } from "react";
import type { AiPromptMode } from "../ai-prompt/store";
import type {
  AutoFlowExecutionMode,
  AutoFlowLiveBadge,
  AutoFlowOptions,
  AutoFlowScopeMode,
  AutoFlowWorkerModel,
} from "./types";

export const DEFAULT_AUTO_FLOW_OPTIONS: AutoFlowOptions = {
  executionMode: "serial",
  maxConcurrency: 2,
  scopeMode: "all",
  expandSubGraphs: true,
  pauseOnBlocked: true,
  skipDoneNodes: true,
  includeExperiments: false,
  autoVerifyEachStep: true,
  workerModel: "pro",
  pollIntervalSec: 3,
  promptMode: "inherit",
};

const STORAGE_KEY = "devmap_auto_flow_options_v1";

function isExecutionMode(v: unknown): v is AutoFlowExecutionMode {
  return v === "serial" || v === "parallel_wave";
}

function isScopeMode(v: unknown): v is AutoFlowScopeMode {
  return v === "all" || v === "selected" || v === "from_selected";
}

function isWorkerModel(v: unknown): v is AutoFlowWorkerModel {
  return v === "pro" || v === "flash" || v === "flash_lite";
}

function isPromptMode(v: unknown): v is "inherit" | AiPromptMode {
  return (
    v === "inherit" ||
    v === "plugin" ||
    v === "fast" ||
    v === "experiment" ||
    v === "architect"
  );
}

function loadOptionsFromStorage(): AutoFlowOptions {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AUTO_FLOW_OPTIONS;
    const parsed = JSON.parse(raw) as Partial<AutoFlowOptions>;
    return {
      executionMode: isExecutionMode(parsed.executionMode)
        ? parsed.executionMode
        : DEFAULT_AUTO_FLOW_OPTIONS.executionMode,
      maxConcurrency:
        typeof parsed.maxConcurrency === "number" &&
        parsed.maxConcurrency >= 2 &&
        parsed.maxConcurrency <= 3
          ? Math.round(parsed.maxConcurrency)
          : DEFAULT_AUTO_FLOW_OPTIONS.maxConcurrency,
      scopeMode: isScopeMode(parsed.scopeMode)
        ? parsed.scopeMode
        : DEFAULT_AUTO_FLOW_OPTIONS.scopeMode,
      expandSubGraphs:
        typeof parsed.expandSubGraphs === "boolean"
          ? parsed.expandSubGraphs
          : DEFAULT_AUTO_FLOW_OPTIONS.expandSubGraphs,
      pauseOnBlocked:
        typeof parsed.pauseOnBlocked === "boolean"
          ? parsed.pauseOnBlocked
          : DEFAULT_AUTO_FLOW_OPTIONS.pauseOnBlocked,
      skipDoneNodes:
        typeof parsed.skipDoneNodes === "boolean"
          ? parsed.skipDoneNodes
          : DEFAULT_AUTO_FLOW_OPTIONS.skipDoneNodes,
      includeExperiments:
        typeof parsed.includeExperiments === "boolean"
          ? parsed.includeExperiments
          : DEFAULT_AUTO_FLOW_OPTIONS.includeExperiments,
      autoVerifyEachStep:
        typeof parsed.autoVerifyEachStep === "boolean"
          ? parsed.autoVerifyEachStep
          : DEFAULT_AUTO_FLOW_OPTIONS.autoVerifyEachStep,
      workerModel: isWorkerModel(parsed.workerModel)
        ? parsed.workerModel
        : DEFAULT_AUTO_FLOW_OPTIONS.workerModel,
      pollIntervalSec:
        typeof parsed.pollIntervalSec === "number" &&
        parsed.pollIntervalSec >= 2 &&
        parsed.pollIntervalSec <= 300
          ? Math.round(parsed.pollIntervalSec)
          : DEFAULT_AUTO_FLOW_OPTIONS.pollIntervalSec,
      promptMode: isPromptMode(parsed.promptMode)
        ? parsed.promptMode
        : DEFAULT_AUTO_FLOW_OPTIONS.promptMode,
    };
  } catch {
    return DEFAULT_AUTO_FLOW_OPTIONS;
  }
}

let currentOptions: AutoFlowOptions = loadOptionsFromStorage();
const optionListeners = new Set<() => void>();

function emitOptions() {
  for (const l of optionListeners) l();
}

function subscribeOptions(listener: () => void) {
  optionListeners.add(listener);
  return () => {
    optionListeners.delete(listener);
  };
}

function getOptionsSnapshot(): AutoFlowOptions {
  return currentOptions;
}

export function updateAutoFlowOptions(patch: Partial<AutoFlowOptions>) {
  currentOptions = { ...currentOptions, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(currentOptions));
  } catch {
    // Ignore storage quota or private mode failures
  }
  emitOptions();
}

export function useAutoFlowOptions(): [
  AutoFlowOptions,
  (patch: Partial<AutoFlowOptions>) => void,
] {
  const options = useSyncExternalStore(
    subscribeOptions,
    getOptionsSnapshot,
    getOptionsSnapshot
  );
  const update = useCallback((patch: Partial<AutoFlowOptions>) => {
    updateAutoFlowOptions(patch);
  }, []);
  return [options, update];
}

// Lightweight cross-slot UI coordination store
export type AutoFlowDrawerTab = "queue" | "logs";

export type AutoFlowUiState = {
  drawerOpen: boolean;
  activeTab: AutoFlowDrawerTab;
  liveBadge: AutoFlowLiveBadge;
};

let currentUi: AutoFlowUiState = {
  drawerOpen: false,
  activeTab: "queue",
  liveBadge: { status: "idle", done: 0, total: 0 },
};

const uiListeners = new Set<() => void>();

function emitUi() {
  for (const l of uiListeners) l();
}

function subscribeUi(listener: () => void) {
  uiListeners.add(listener);
  return () => {
    uiListeners.delete(listener);
  };
}

function getUiSnapshot(): AutoFlowUiState {
  return currentUi;
}

export function openAutoFlowDrawer(presetScopeMode?: AutoFlowScopeMode) {
  if (presetScopeMode) {
    updateAutoFlowOptions({ scopeMode: presetScopeMode });
  }
  currentUi = { ...currentUi, drawerOpen: true };
  emitUi();
}

export function closeAutoFlowDrawer() {
  if (!currentUi.drawerOpen) return;
  currentUi = { ...currentUi, drawerOpen: false };
  emitUi();
}

export function toggleAutoFlowDrawer() {
  currentUi = { ...currentUi, drawerOpen: !currentUi.drawerOpen };
  emitUi();
}

export function setAutoFlowDrawerTab(activeTab: AutoFlowDrawerTab) {
  if (currentUi.activeTab === activeTab) return;
  currentUi = { ...currentUi, activeTab };
  emitUi();
}

export function setAutoFlowLiveBadge(liveBadge: AutoFlowLiveBadge) {
  if (
    currentUi.liveBadge.status === liveBadge.status &&
    currentUi.liveBadge.done === liveBadge.done &&
    currentUi.liveBadge.total === liveBadge.total
  ) {
    return;
  }
  currentUi = { ...currentUi, liveBadge };
  emitUi();
}

export function useAutoFlowUiState(): AutoFlowUiState {
  return useSyncExternalStore(subscribeUi, getUiSnapshot, getUiSnapshot);
}
