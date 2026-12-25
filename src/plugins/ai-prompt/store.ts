import { useCallback, useSyncExternalStore } from "react";

export type AiPromptMode = "plugin" | "fast" | "experiment" | "architect";

export type AiPromptModeMeta = {
  id: AiPromptMode;
  shortLabel: string;
  label: string;
  summary: string;
  suitableFor: string;
  examples: string[];
  promptBehavior: string;
};

export const AI_PROMPT_MODES: AiPromptModeMeta[] = [
  {
    id: "plugin",
    shortLabel: "插件化",
    label: "插件化专注",
    summary: "独立模块封装 + 最小宿主侵入 + 单点聚焦",
    suitableFor: "新增独立功能、扩展组件或新工具时选用",
    examples: [
      "新增右侧面板/工具栏功能",
      "接入新插件或独立服务",
      "低耦合可单独迭代的新需求",
    ],
    promptBehavior:
      "约束 AI 将逻辑封装到独立插件/模块文件，仅对宿主做最小注册挂载，禁止顺手改无关代码。",
  },
  {
    id: "fast",
    shortLabel: "极速",
    label: "极速补丁",
    summary: "直奔修改点、最小改动、跳过冗余废话",
    suitableFor: "修 Bug、改文案样式或小范围微调时选用",
    examples: [
      "修复明确报错或交互异常",
      "调整按钮样式/文案/图标",
      "补一个小字段或局部优化",
    ],
    promptBehavior:
      "要求 AI 直奔目标文件与根因，做最小外科手术式改动，跳过冗长铺垫与无关重构。",
  },
  {
    id: "experiment",
    shortLabel: "实验",
    label: "实验沙盘",
    summary: "隔离试错不污染主线，随时可转正或拆除",
    suitableFor: "探索不确定想法、做原型验证或实验分支时选用",
    examples: [
      "验证新交互/视觉方案",
      "试探性引入新库或替代实现",
      "随时可能推翻重来的实验节点",
    ],
    promptBehavior:
      "要求 AI 将改动隔离在独立实验模块或开关内，不污染主线稳定代码，方便转正或拆除。",
  },
  {
    id: "architect",
    shortLabel: "规划",
    label: "拆解规划",
    summary: "先定接口边界与待办子任务，再稳步落地",
    suitableFor: "需求模糊、跨多文件联动或复杂模块开工前选用",
    examples: [
      "新子系统/模块组初期设计",
      "涉及数据结构与多处联动的重构",
      "先把大需求拆清 checklist 再动手",
    ],
    promptBehavior:
      "要求 AI 先梳理上下游接口契约、补全或细化 checklist/子模块，对齐边界后再稳步落地。",
  },
];

export function getAiPromptModeMeta(mode: AiPromptMode): AiPromptModeMeta {
  return (
    AI_PROMPT_MODES.find((m) => m.id === mode) ?? AI_PROMPT_MODES[0]
  );
}

export type AiPromptPreferences = {
  mode: AiPromptMode;
  autoExperimentMode: boolean;
  includePredecessorContext: boolean;
  includeProjectConventions: boolean;
  includeFastProtocol: boolean;
  customSuffix: string;
};

export const DEFAULT_AI_PROMPT_PREFS: AiPromptPreferences = {
  mode: "plugin",
  autoExperimentMode: true,
  includePredecessorContext: true,
  includeProjectConventions: true,
  includeFastProtocol: true,
  customSuffix: "",
};

const STORAGE_KEY = "devmap_ai_prompt_prefs_v1";

function isValidMode(value: unknown): value is AiPromptMode {
  return (
    value === "plugin" ||
    value === "fast" ||
    value === "experiment" ||
    value === "architect"
  );
}

function loadPrefsFromStorage(): AiPromptPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AI_PROMPT_PREFS;
    const parsed = JSON.parse(raw) as Partial<AiPromptPreferences>;
    return {
      mode: isValidMode(parsed.mode)
        ? parsed.mode
        : DEFAULT_AI_PROMPT_PREFS.mode,
      autoExperimentMode:
        typeof parsed.autoExperimentMode === "boolean"
          ? parsed.autoExperimentMode
          : DEFAULT_AI_PROMPT_PREFS.autoExperimentMode,
      includePredecessorContext:
        typeof parsed.includePredecessorContext === "boolean"
          ? parsed.includePredecessorContext
          : DEFAULT_AI_PROMPT_PREFS.includePredecessorContext,
      includeProjectConventions:
        typeof parsed.includeProjectConventions === "boolean"
          ? parsed.includeProjectConventions
          : DEFAULT_AI_PROMPT_PREFS.includeProjectConventions,
      includeFastProtocol:
        typeof parsed.includeFastProtocol === "boolean"
          ? parsed.includeFastProtocol
          : DEFAULT_AI_PROMPT_PREFS.includeFastProtocol,
      customSuffix:
        typeof parsed.customSuffix === "string" ? parsed.customSuffix : "",
    };
  } catch {
    return DEFAULT_AI_PROMPT_PREFS;
  }
}

let currentSnapshot: AiPromptPreferences = loadPrefsFromStorage();
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): AiPromptPreferences {
  return currentSnapshot;
}

export function updateAiPromptPrefs(patch: Partial<AiPromptPreferences>) {
  currentSnapshot = { ...currentSnapshot, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(currentSnapshot));
  } catch {
    // Ignore storage quota or private mode failures
  }
  emitChange();
}

export function useAiPromptPrefs(): [
  AiPromptPreferences,
  (patch: Partial<AiPromptPreferences>) => void,
] {
  const prefs = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const update = useCallback((patch: Partial<AiPromptPreferences>) => {
    updateAiPromptPrefs(patch);
  }, []);
  return [prefs, update];
}
